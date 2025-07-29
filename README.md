# mumble-baresip
this project combines the mumble client and baresip for creating an SIP <-> Mumble Bridge.

> the old go proof of concept can be found here: [go-poc](https://github.com/alangecker/mumble-baresip/tree/go-poc)


## Limitations
- No parallel incoming calls via the same SIP account currently possible
- the ZeroC Ice javascript package [doesn't support all required features](https://github.com/zeroc-ice/ice/issues/194) with direct connections to mumble. We need therefore an additional python script running


## Requirements
- Mumble server with ICE enabled
- ice_proxy python script running along the mumble server
- pipewire installed & running
- baresip (unknown version requirement) installed and accessible via `baresip` command
- go >= 1.24.4
- [Bun](https://bun.sh/) installed

## Setup
```sh
git clone https://github.com/alangecker/mumble-baresip.git 

# building mumble-client
cd mumble-baresip/mumble-client
go build .
cd ..

# adjusting configs
nano config.yaml
```


## starting
```sh
bun run src/main.ts
```

