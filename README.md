# mumble-baresip
this project combines the mumble client and baresip for creating an SIP <-> Mumble Bridge.

> the old go proof of concept can be found here: [go-poc](https://github.com/alangecker/mumble-baresip/tree/go-poc)


## Limitations
- No parallel incoming calls via the same SIP account currently possible
- the ZeroC Ice javascript package [doesn't support all required features](https://github.com/zeroc-ice/ice/issues/194) with direct connections to mumble. We need therefore an additional python script running
- Using the mumble GUI is quite hacky and can break easily with future mumble updates. This should be changed to a stable headless variant like [gumble](https://github.com/Stieneee/gumble)


## Requirements
- Mumble server with ICE enabled
- ice_proxy python script running along the mumble server
- pipewire installed & running
- mumble >= 1.5 installed and accessible via `mumble` command
- baresip (unknown version requirement) installed and accessible via `baresip` command
- [Bun](https://bun.sh/) installed

## configuring
adjust `config.yaml` accordingly

## starting
```sh
bun run src/main.ts
```

