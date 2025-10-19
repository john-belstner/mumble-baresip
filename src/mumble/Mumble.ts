import { EventEmitter } from "node:events"
import { getPipewirePortsByName } from "../pipewire";
import { getLogger, Logger } from "../logger";
import { ChildProcess, spawn } from "node:child_process";
import config from "../config";
import readline from 'node:readline'

export declare interface Mumble {
    on(event: 'chatMessage', listener: (msg: string) => void): this;
    on(event: 'gone', listener: () => void): this;
    on(event: 'connected', listener: () => void): this;
}

export interface MumbleOptions {
    host: string
    port?: number
    username?: string
    serverPassword?: string
    accessTokens?: string[]
    channel?: string
    insecureSkipVerify?: boolean
}

/**
 * we utilize the normal mumble binary, which limits us quite a lot,
 * e.g. we don't have (easy) access to chat messages or whether the user
 * got kicked out.
 * 
 * this class combines the mumble process with missing infomations via our
 * ICE proxy
 */
let i = 0
export class Mumble extends EventEmitter {
    logger: Logger
    isCallActive = true
    private process: ChildProcess
    private applicationName: string
    constructor(readonly mumbleConfig: MumbleOptions) {
        super()
        this.logger = getLogger("mumble", mumbleConfig.username || "")
        this.logger.info("starting mumble")
        this.applicationName = "mumble"+(i++)

        const args = [
            "-server", mumbleConfig.host+":"+(mumbleConfig.port || 64738),
            "-username", mumbleConfig.username || "",
            "-password", mumbleConfig.serverPassword || "",
            "-channel", mumbleConfig.channel || "",
            "-pipewire-name", this.applicationName,
        ]

        if(mumbleConfig.insecureSkipVerify) {
            args.push("-insecure")
        }
        if(mumbleConfig.accessTokens) {
            args.push("-access-tokens", mumbleConfig.accessTokens.join(","))
        }
        this.logger.debug(`${config.mumble_client_binary} ${args.join(" ")}`)
        this.process = spawn(config.mumble_client_binary, args,
            {
                env: {
                    XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
                    PIPEWIRE_AUTOCONNECT: "0",
                }
            }
        )
        const rl = readline.createInterface({
            input: this.process.stdout!
        })
        rl.on("line", (line) => {
            try {
                const l = JSON.parse(line.trim())
                switch(l.event) {
                    case "connected":
                        this.logger.info(`connection to ${this.mumbleConfig.host} established`)
                        this.emit("connected")
                        break
                    case "textMessage":
                        this.logger.info(`got chatMessage: `+l.message)
                        this.emit("chatMessage", l.message)
                        break
                }
            } catch(err) {
                this.logger.debug(`stdout | ${line}`)
            }
        })

        this.process.stderr?.on('data', (data) => {
            const lines = data.toString().trim().split('\n')
            for(let line of lines) {
                if(!line) continue
                this.logger.debug(`stderr | ${line}`)
            }
        });
        this.process.on('close', (code) => {
            this.logger.info(`mumble process exited with code ${code}`);
            this.emit("gone")
        });
    }
    async getPipewirePorts(): Promise<{capture: number[], playback: number[]}> {
        return getPipewirePortsByName(this.applicationName)
    }
    sendMessage(msg: string) {
        this.logger.info("sending message ", msg)
        this.process.stdin?.write(JSON.stringify({
            action: "sendMessage",
            content: msg
        })+"\n")
    }
    close() {
        this.process.kill()
    }
}