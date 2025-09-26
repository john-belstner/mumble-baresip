import EventEmitter from "node:events"
import { ChildProcess, spawn } from 'node:child_process'
import { writeBaresipConfig } from "./config"
import { getPipewirePorts } from "../pipewire"
import { getLogger, Logger } from "../logger"
import config from "../config"
import { TcpNetstring } from "./TcpNetstring"
let i = 0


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
    ctrlTcp: TcpNetstring
    configDirectory: string
    constructor() {
        super()
        const tcpPort = 14000+i
        this.configDirectory = writeBaresipConfig({
            ctrl_tcp_listen: '127.0.0.1:'+tcpPort
        })
        this.pipewireName = 'baresip'+i
        this.log = getLogger("baresip")
        i++
        this.on("call_ended", () => this.isCallActive = false)
        this.on("call_rejected", () => this.isCallActive = false)
        this.on("call_timeout", () => this.isCallActive = false)
        this.on("incoming_call", () => this.isCallActive = true)

        this.ctrlTcp = new TcpNetstring(tcpPort)
        this.ctrlTcp.on("CALL_INCOMING", (event) => {
            this.emit('incoming_call', event.peerdisplayname)
        })
        this.ctrlTcp.on("CALL_CLOSED", () => {
            this.emit('call_ended')
        })
    }
    async getPipewirePorts(): Promise<{capture: number[], playback: number[]}> {
        return getPipewirePorts(this.pipewireName)
    }

    async startProcess() {
        await new Promise<void>((resolve, reject) => {
            this.log.info("starting baresip process")
            this.process = spawn(config.baresip_command, [
                    '-c',
                    '-f', this.configDirectory,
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
                    if(line.match(/rejecting incoming call/)) this.emit('call_rejected')
                    if(line.match(/Connection reset by peer|Local timeout/)) this.emit('call_timeout')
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
        
                }
            });
    
            this.process.on('close', (code) => {
                this.log.warn(`baresip process exited with code ${code}`);
            });
        })

        await this.ctrlTcp.connect()
    }
    connectToServer(config: SipConfig, register = true) {
        this.log = getLogger("baresip", config.username+"@"+config.hostname)
        return new Promise<void>((resolve, reject) => {
            if(register) {
                this.log.info("registering at "+config.hostname)
                this.ctrlTcp.on("REGISTER_OK", resolve)
                this.ctrlTcp.on("REGISTER_FAIL", (event) => reject(new Error(`Error registering user agent (${event.params})`)))
            }
            // this.process?.stdin?.write(`/uanew \n`)
            this.ctrlTcp.command('uanew', `<sip:${config.username}@${config.hostname}:${config.port || 5060}>;auth_pass=${config.password};regint=${register ? 1 : 0}`)
            if(!register) resolve()
        })
    }
    async call(number: string) {
        this.log.info("calling "+number)
        this.isCallActive = true
        await this.ctrlTcp.command('dial', number)

    }
    async accept() {
        this.log.info("accepting")
        await this.ctrlTcp.command('accept')
    }
    async hangup() {
        if(!this.isCallActive) return
        this.log.info("hangup")
        this.isCallActive = false
        await this.ctrlTcp.command('hangup')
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

