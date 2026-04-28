# mumble-baresip

A SIP <-> Mumble audio bridge.

The current build runs in **permanent-bridge mode**: each Mumble channel
is permanently bridged to a fixed SIP endpoint. The bridge places one
SIP call per (channel, URI) pair on startup and keeps it up, supervising
both legs and re-establishing on failure with exponential backoff.

Typical use case: connecting an embedded SIP device (e.g. a baresip 4.3
intercom client with multiple endpoints `VG1@…`, `VG2@…`, `VG3@…`) into
Mumble, with one channel mapped to each endpoint.

> An older PSTN-gateway mode (incoming PSTN calls land in a Mumble
> channel; Mumble users can dial out via `/call`) is preserved in this
> repo but no longer wired into `main.ts`. The legacy Go proof of
> concept lives at [go-poc](https://github.com/alangecker/mumble-baresip/tree/go-poc).

## Requirements

- Mumble server >= 1.4
- PipeWire installed and running (under the same user that runs the bridge)
- `baresip` installed and on `PATH` (any reasonably recent version)
- Go >= 1.24.4 (to build the Mumble client helper)
- [Bun](https://bun.sh/) installed
- The remote SIP endpoint must be configured to **auto-answer** —
  the bridge does not retry past a hangup the device initiates;
  if nobody answers, the call closes and we reconnect.

## Setup

```sh
git clone https://github.com/alangecker/mumble-baresip.git
cd mumble-baresip

# Build the Go Mumble client helper.
go build -C mumble-client .

# JS deps
bun install

# Configure
nano config.yaml
```

The legacy `mumble-chat-listener` Go binary is only needed for the
PSTN gateway mode and can be skipped.

## Configuration

`config.yaml` is read from the current working directory. A fully
annotated example ships in this repo. The key sections:

```yaml
mumble:
    host: "mumble.example.com"
    port: 64738
    insecureSkipVerify: true        # accept self-signed certs
    accessTokens:                    # optional, sent on connect
      - sehr_geheim

# The bridge's own SIP UA. No registrar is contacted; the bridge
# sends INVITEs directly to the URIs listed under `bridges` below.
sip_account:
    hostname: device.local
    port: 5060
    username: bridge                 # local-part used in the From: header
    password: ""                     # only used if the device challenges 401/407

# One bridge per (channel, sip_uri) pair.
bridges:
    - channel: "Alpha"
      sip_uri: "sip:VG1@device.local"
      username: "VG1-bridge"         # optional; defaults to channel name
    - channel: "Bravo"
      sip_uri: "sip:VG2@device.local"

reconnect:
    initial_delay_ms: 1000
    max_delay_ms: 30000
```

### Notes on configuration

- **Mumble usernames must be unique on the server.** The bridge
  refuses to start if two entries collide. If the channel name
  is also a valid Mumble username (no spaces or odd characters)
  you can omit `username`; otherwise set it explicitly.
- **Channel names** can be a top-level name (e.g. `"Alpha"`) or a
  full path (e.g. `"Root/Lobby/Alpha"`). The Go Mumble client
  uses gumble's `Channels.Find` semantics.
- **Codec selection.** The bundled baresip config offers G.711
  (PCMU/PCMA) and G.722 only. Opus is intentionally excluded so
  the bridge interoperates with embedded clients that may not
  have Opus built in. To re-enable, add `'opus.so'` back to the
  `modules` list in `src/baresip/config.ts`.

## Running

```sh
bun run src/main.ts
```

The process spawns one `baresip` child and one `mumble-client` child
per bridge entry, and dials the SIP URI as soon as both children are
ready. Logs are tagged per bridge by channel name.

`Ctrl+C` (SIGINT) tears down all bridges cleanly: each leg gets a
SIP `BYE` and the Mumble client is asked to disconnect.

## How it works

For each bridge entry the supervisor runs the following lifecycle:

1. Spawn the Go `mumble-client` binary, joining the configured Mumble
   channel under the configured username. Wait for the `connected`
   event on stdout.
2. Spawn `baresip` with a per-instance temp config dir, a unique
   `application.name` for PipeWire, and ctrl_tcp on `14000+i`.
3. Issue `uanew … regint=0` (no registration), then `dial <sip_uri>`.
4. Once the call is up, link the four audio streams via `pw-link`:
    - Mumble playback ports → baresip capture ports (talk to device)
    - baresip playback ports → Mumble capture ports (hear device)
5. Watch for either leg dropping. If anything dies, hang up the
   call, kill both child processes, wait `reconnect.initial_delay_ms`
   (doubling on each consecutive failure, capped at `max_delay_ms`),
   then start over from step 1. The backoff resets on every successful
   establishment.

## Operational notes

- One `baresip` process per bridge. ctrl_tcp ports are auto-assigned
  starting at 14000.
- All audio is routed via PipeWire on the host running the bridge.
  PipeWire must be running for the user that runs `bun run`. The
  bridge spawns children with `PIPEWIRE_AUTOCONNECT=0` so every
  link is explicit; nothing is auto-routed.
- Metrics: `metrics.enabled` exposes a Prometheus endpoint, but the
  shipped gauges target the legacy call-flow model and will report
  zeroes in permanent-bridge mode. Bridge-specific metrics
  (`bridge_up`, `bridge_redials_total`, etc.) are a TODO.

## Re-enabling legacy PSTN gateway mode

The old PSTN flow code is still present (`src/IncomingCall.ts`,
`src/IncomingCallListener.ts`, `src/OutgoingCall.ts`,
`src/ringing.ts`, `src/messages.ts`, `src/mumble/ChatListener.ts`,
`src/utils.ts`) but is no longer imported. To restore it:

1. Re-add the legacy config keys (`country_calling_code`, `ringtone`,
   `incoming_to_channel`, `incoming_sip_server`, `outgoing_sip_server`)
   to `config.yaml`.
2. Build the second helper: `go build -C mumble-chat-listener .`
3. Install `ffmpeg` (the legacy code uses `ffplay` for ringtones).
4. Restore the legacy entrypoint logic in `src/main.ts` (instantiate
   `IncomingCallListener` for each `incoming_sip_server` and a
   `MumbleChatListener` for `/call` handling — see the git history
   prior to the permanent-bridge refactor).
