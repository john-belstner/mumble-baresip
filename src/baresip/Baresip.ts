import EventEmitter from "node:events"
import { ChildProcess, spawn } from 'node:child_process'
import { writeBaresipConfig } from "./config"
import { getPipewirePorts } from "../pipewire"
import { getLogger, Logger } from "../logger"
import config from "../config"
let i = 0

const configDirectory = writeBaresipConfig({})

export interface SipConfig {
    hostname: string
    port?: number
    username: string
    password: string
}

export class Baresip extends EventEmitter {
    process: ChildProcess|null = null
    pipewireName: string
    isCallActive = false
    log: Logger
    constructor() {
        super()
        this.pipewireName = 'baresip'+i
        this.log = getLogger("baresip")
        i++
        this.on("call_ended", () => this.isCallActive = false)
        this.on("call_rejected", () => this.isCallActive = false)
        this.on("call_timeout", () => this.isCallActive = false)
        this.on("incoming_call", () => this.isCallActive = true)
    }
    async getPipewirePorts(): Promise<{capture: number[], playback: number[]}> {
        return getPipewirePorts(this.pipewireName)
    }


    startProcess() {
        return new Promise<void>((resolve, reject) => {
            this.log.info("starting baresip process")
            this.process = spawn(config.baresip_command, [
                    '-c',
                    '-f', configDirectory,
                ], {
                    env: {
                        PIPEWIRE_PROPS: JSON.stringify({"application.name": this.pipewireName}),
                        XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
                        PIPEWIRE_AUTOCONNECT: "0"
                    },
                    stdio: ['pipe', 'pipe', 'pipe']
                }
            )
            this.process.stdout?.on('data', (data: Buffer) => {
                const lines = data.toString().trim().replace(/\r/g, '\n').split('\n')
                if(lines.includes('baresip is ready.')) resolve()

                for(const line of lines) {
                    if(!line) continue
                    this.log.debug(`stdout | ${line}`)
                    if(line.match(/^reg/)) this.emit('ua_register_error')
                    if(line.match(/Call with .* terminated/)) this.emit('call_ended')
                    if(line.match(/rejecting incoming call/)) this.emit('call_rejected')
                    if(line.match(/Connection reset by peer|Local timeout/)) this.emit('call_timeout')
                    const incomingCall = line.match(/Incoming call from: ([\+0-9]+)/)
                    if(incomingCall) {
                        this.emit('incoming_call', incomingCall[1])
                    }
                }
            });
    
            this.process.stderr?.on('data', (data: Buffer) => {
                const lines = data.toString()
                    .trim()
                    .replace(/\r/g, '\n')
                    .split('\n')
                    .filter(l => !!l)
                for(const [index, line] of lines.entries()) {
                    if(!line) continue

                    if(lines[index+1]?.startsWith(line)) {
                        // line is echoed back from stdin byte by byte
                        // and still building up -> ignore until finished
                        continue
                    }
                    this.log.debug(`stderr | ${line}`)
                    if(line.includes("useragent registered successfully!")) this.emit('ua_register_success')
        
                }
            });
    
            this.process.on('close', (code) => {
                this.log.warn(`baresip process exited with code ${code}`);
            });
        })
    }
    connectToServer(config: SipConfig, register = true) {
        this.log = getLogger("baresip", config.username+"@"+config.hostname)
        return new Promise<void>((resolve, reject) => {
            if(register) {
                this.log.info("registering at "+config.hostname)
                this.once('ua_register_success', resolve)
                this.once('ua_register_error', () => reject(new Error('Error registering user agent')))
            }
            this.process?.stdin?.write(`/uanew <sip:${config.username}@${config.hostname}:${config.port || 5060}>;auth_pass=${config.password};regint=${register ? 1 : 0}\n`)
            if(!register) resolve()
        })
    }
    call(number: string) {
        this.log.info("calling "+number)
        this.isCallActive = true
        this.process?.stdin?.write(`/dial ${number}\n`)
        // disable stats
        this.process?.stdin?.write(`/statmode\n`)
    }
    accept() {
        this.log.info("accepting")
        this.process?.stdin?.write(`/accept\n`)   
        // disable stats
        this.process?.stdin?.write(`/statmode\n`)
    }
    hangup() {
        if(!this.isCallActive) return
        this.log.info("hangup")
        this.isCallActive = false
        this.process?.stdin?.write(`/hangup\n`)
    }
    async dtmf(code: string) {
        if(!this.process?.stdin) return
        this.log.info("sending DTMF codes: "+code)
        for(let i=0;i<code.length;i++) {
            this.process.stdin.write(code[i])
            await new Promise((resolve) => setTimeout(resolve, 200))
        }
    }
}

