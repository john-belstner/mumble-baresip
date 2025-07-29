import { EventEmitter } from 'node:events';
import * as websocket from 'websocket'
import { getLogger, Logger } from '../logger';
export interface TextMessage {
    user: string,
    channel_id: number,
    channel_name: string,
    message: string
}
export interface MumbleUser {
    name: string,
    channel_id: number,
    channel_name: string,
}

export declare interface MumbleIceProxy {
    on(event: 'message', listener: (msg: TextMessage) => void): this;
    on(event: 'userList', listener: (users: MumbleUser[]) => void): this;
}

export class MumbleIceProxy extends EventEmitter {
    socket: WebSocket|null = null
    userList: MumbleUser[] = []
    shouldClose = false
    log: Logger
    constructor(readonly websocketUrl: string, readonly token: string) {
        super()
    }
    connect() { 
        this.log = getLogger("mumbleIceProxy")
        this.socket = new WebSocket(this.websocketUrl);
        this.socket.addEventListener("open", () => {
            this.log.info("connected to ice-websocket bridge")
            this.socket?.send(this.token)
        })
        this.socket.addEventListener("message", this.onMessage.bind(this));
        this.socket.addEventListener("error", (err) => {
            this.log.error(err)
        })
        this.socket.addEventListener("close", (ev) => {
            console.log(ev?.reason)
            if(this.shouldClose) return
            this.log.warn("websocket connection closed, retying in 1s...")
            setTimeout(this.connect.bind(this), 1000)
        })
    }
    onMessage(msg: MessageEvent) {
        const data = JSON.parse(msg.data)
        if(data.type == 'userList') {
            this.userList = data.users
            this.emit('userList', data.users)
        } else if(data.type == "userTextMessage") {
            this.emit('message', data as TextMessage)
        }
    }
    sendMessage(channelId: number, message: string) {
        this.socket?.send(JSON.stringify({
            channel_id: channelId,
            message
        }))
    }
    close() {
        this.shouldClose = true
        this.socket?.close()
    }
}


