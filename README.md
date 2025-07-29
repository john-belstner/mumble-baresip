# mumble-baresip
finally A SIP <-> Mumble Bridge!

> the old proof of concept can be found here: [go-poc](https://github.com/alangecker/mumble-baresip/tree/go-poc)


## Limitations
- No parallel incoming calls via the same SIP account currently possible

## Requirements
- Mumble server >= 1.4
- pipewire installed & running
- baresip (unknown version requirement) installed and accessible via `baresip` command
- go >= 1.24.4
- [Bun](https://bun.sh/) installed

## Setup
```sh
git clone https://github.com/alangecker/mumble-baresip.git 
cd mumble-baresip

# building go projects
go build -C mumble-client .
go build -C mumble-chat-listener .

# adjusting configs
nano config.yaml
```


## starting
```sh
bun run src/main.ts
```

