import EventEmitter from "node:events"
import { ChildProcess, spawn } from 'node:child_process'
import { writeBaresipConfig } from "./config"
import { watchForNewPipewireNodes } from "../pipewire"
import { getLogger, Logger } from "../logger"
import config from "../config"
import { TcpNetstring } from "./TcpNetstring"
import { BaresipCall } from "./BaresipCall"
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
    log: Logger
    ctrlTcp: TcpNetstring
    configDirectory: string
    activeCalls = new Map<string, BaresipCall>()

    lastCreatedCaptureNodeId: number|null = null
    lastCreatedPlaybackNodeId: number|null = null
    constructor() {
        super()
        const tcpPort = 14000+i
        this.configDirectory = writeBaresipConfig({
            ctrl_tcp_listen: '127.0.0.1:'+tcpPort
        })
        this.pipewireName = 'baresip'+i
        i++

        this.log = getLogger("baresip")

        this.ctrlTcp = new TcpNetstring(tcpPort, this.log)
        this.ctrlTcp.on("CALL_INCOMING", (event) => {
            const call = new BaresipCall(this, event.id, event.peerdisplayname)
            this.activeCalls.set(event.id, call)
            this.emit('incoming_call', call)
        })
        this.ctrlTcp.on("CALL_CLOSED", (event) => {
            this.activeCalls.get(event.id)?.emit("closed")
            this.activeCalls.delete(event.id)
        })
        this.ctrlTcp.on("CALL_ESTABLISHED", async (event) => {
            const call = this.activeCalls.get(event.id)
            if(!call) return
            if(!this.lastCreatedCaptureNodeId || !this.lastCreatedPlaybackNodeId) {
                // allow a short delay
                await new Promise(resolve => setTimeout(resolve, 500))
            }
            if(!this.lastCreatedCaptureNodeId || !this.lastCreatedPlaybackNodeId) {
                this.log.error("call established. but either capture or playback pipewire node is missing")
                call.hangup()
            } else {
                call.captureNodeId  = this.lastCreatedCaptureNodeId
                call.playbackNodeId = this.lastCreatedPlaybackNodeId
                
                this.lastCreatedCaptureNodeId = null
                this.lastCreatedPlaybackNodeId = null

                call.emit("established")
            }
        })

        watchForNewPipewireNodes(this.pipewireName, (node) => {
            this.log.debug('new pipewire node', node)
            if(node.mediaName == 'baresip-capture') {
                this.lastCreatedCaptureNodeId = node.id
            } else {
                this.lastCreatedPlaybackNodeId = node.id
            }
        })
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
        this.ctrlTcp.log = this.log
        return new Promise<void>((resolve, reject) => {
            if(register) {
                this.log.info("registering at "+config.hostname)
                this.ctrlTcp.on("REGISTER_OK", resolve)
                this.ctrlTcp.on("REGISTER_FAIL", (event) => reject(new Error(`Error registering user agent (${event.params})`)))
            }
            this.ctrlTcp.command('uanew', `<sip:${config.username}@${config.hostname}:${config.port || 5060}>;auth_pass=${config.password};regint=${register ? 1 : 0}`)
            if(!register) resolve()
        })
    }
    async call(number: string) {
        this.log.info("calling "+number)
        const callIdProm = new Promise((resolve) => {
            this.ctrlTcp.once("CALL_OUTGOING", (event) => resolve(event.id))
        })

        await this.ctrlTcp.command('dial', number)
        const callId = await callIdProm as string

        const call = new BaresipCall(this, callId, number)
        this.activeCalls.set(callId, call)
        
        return call
    }
    /**
     * @todo this should target a specific call
     */
    async dtmf(code: string) {
        if(!this.process?.stdin) return
        this.log.info("sending DTMF codes: "+code)
        for(let i=0;i<code.length;i++) {
            await this.ctrlTcp.command("sndcode", code[i])
            await new Promise((resolve) => setTimeout(resolve, 200))
        }
    }
}

