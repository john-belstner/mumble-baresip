import EventEmitter from "node:events"
import net from "node:net"
import { getLogger, Logger } from "../logger"


export class TcpNetstring extends EventEmitter {
    client: net.Socket
    log: Logger
    shouldClose = false
    constructor(readonly port: number, log: Logger) {
        super()
        this.log = log
    }
    connect(){
        let buffer = ""
        return new Promise<void>((resolve) => {
            this.client = net.createConnection({ port: this.port, host: '127.0.0.1' }, () => {
                this.log.info('connected to baresips ctrl_tcp!');
                resolve()
            });
            this.client.on('data', (data) => {
                buffer += data.toString()
                while(true) {
                    const lengthStr = buffer.split(":", 1)[0]
                    const length = parseInt(lengthStr)
                    const endIndex = lengthStr.length+length+1
                    if(buffer.length > endIndex){
                        const res = buffer.slice(lengthStr.length+1, endIndex)
                        buffer = buffer.slice(endIndex+1)
                        const parsed = JSON.parse(res)
                        if(parsed.response) {
                            this.log.debug("got response: "+res)
                            this.emit("response", parsed)
                        } else if(parsed.event) {
                            if(parsed.type === 'CALL_RTCP') continue
                            this.log.debug("got event: "+res)
                            this.emit(parsed.type, parsed)
                        }
                    } else {
                        break
                    }
                }
            });
            this.client.on('end', () => {
                if(!this.shouldClose) {
                    this.log.warn('disconnected from baresip. reconnecting...');
                    this.connect()
                }
            });
        })
    }
    close() {
        this.shouldClose = true
        this.client.destroy()
    }
    send(body: string) {
        this.client.write(`${body.length}:${body},`);
    }
    command(cmd: string, params?: string): Promise<string> {
        const token = Math.random().toString(16).slice(2)
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                this.log.warn("got response timeout")
                reject(new Error("timeout"))
            }, 1000)
            const handler = (body: any) => {
                if(body.token == token) {
                    clearTimeout(timeout)
                    this.removeListener('response', handler)
                    if(body.ok) {
                        resolve(body.data)
                    } else {
                        reject(new Error(body.data))
                    }
                }
            }
            this.addListener('response', handler)

            this.send(JSON.stringify({
                command: cmd,
                token,
                params
            }))
        })
    }
}