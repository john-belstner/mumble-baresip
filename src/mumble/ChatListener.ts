import { EventEmitter } from "node:events"
import { getLogger, Logger } from "../logger"
import { MumbleOptions } from "./Mumble"
import { ChildProcess, spawn } from "node:child_process"
import readline from 'node:readline'
import config from "../config"


export interface ChatMessage {
    channel: string
    user: string
    message: string
}

export declare interface MumbleChatListener {
    on(event: 'message', listener: (msg: ChatMessage) => void): this;
}
export class MumbleChatListener extends EventEmitter {
    logger: Logger
    private process: ChildProcess
    constructor(readonly mumbleConfig: MumbleOptions) {
        super()
        this.logger = getLogger("mumbleChat")
        this.logger.info("starting chat listener")
        const args = [
                "-server", mumbleConfig.host+":"+(mumbleConfig.port || 64738),
                "-username", "TelefonBot",
        ]
        if(mumbleConfig.serverPassword) {
            args.push("-password", mumbleConfig.serverPassword)
        }
        if(mumbleConfig.insecureSkipVerify) {
            args.push("-insecure")
        }
        if(mumbleConfig.accessTokens) {
            args.push("-access-tokens", mumbleConfig.accessTokens.join(","))
        }
        this.logger.debug(`${config.mumble_chat_listener_binary} ${args.join(" ")}`)
        this.process = spawn(config.mumble_chat_listener_binary, args)
        const rl = readline.createInterface({
            input: this.process.stdout!
        })
        rl.on("line", (line) => {
            try {
                const l = JSON.parse(line.trim())
                switch(l.event) {
                    case "textMessage":
                        this.logger.info(`got chatMessage in ${l.channel}: ${l.message}`)
                        this.emit("message", l)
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
            this.logger.info(`mumble chat listener exited with code ${code}`);
            process.exit(1)
        })
    }
}