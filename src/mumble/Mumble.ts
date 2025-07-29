import { EventEmitter } from "node:events"
import { MumbleIceProxy, MumbleUser, TextMessage } from "./MumbleIceProxy";
import { MumbleOptions, MumbleProcess } from "./MumbleProcess";
import { getPipewirePorts } from "../pipewire";
import { getLogger, Logger } from "../logger";

export declare interface Mumble {
    on(event: 'chatMessage', listener: (msg: TextMessage) => void): this;
    on(event: 'gone', listener: () => void): this;
    on(event: 'connected', listener: () => void): this;
}

/**
 * we utilize the normal mumble binary, which limits us quite a lot,
 * e.g. we don't have (easy) access to chat messages or whether the user
 * got kicked out.
 * 
 * this class combines the mumble process with missing infomations via our
 * ICE proxy
 */
export class Mumble extends EventEmitter {
    process: MumbleProcess
    curChannelName: string
    curChannelId: number|null = null
    private wasEverConnected = false
    log: Logger
    isCallActive = true
    constructor(readonly config: MumbleOptions, readonly iceProxy: MumbleIceProxy) {
        super()
        this.log = getLogger("mumble", config.username || "")
        this.log.info("starting mumble")
        this.process = new MumbleProcess(config)
        this.iceProxy.on('userList', this.handleUserList)
        this.iceProxy.on('message', this.handleChatMessage)
        this.handleUserList(this.iceProxy.userList)
    }
    async getPipewirePorts(): Promise<{capture: number[], playback: number[]}> {
        return getPipewirePorts(this.process.pipewireApplicationName)
    }

    private handleUserList = (users: MumbleUser[]) => {
        const me = users.find(u => u.name === this.config.username)
        if(!me) {
            // user seems not to be on the server anymore
            // possible reasons:
            // - got kicked
            // - connection issue
            if(this.wasEverConnected) {
                this.log.info("user is not on the server anymore (got kicked?)")
                this.emit('gone')
                this.close()
            }
        } else {
            this.curChannelName = me.channel_name
            this.curChannelId = me.channel_id

            // first time being connected and in the right channel?
            if(!this.wasEverConnected && me.channel_name == this.config.channel) {
                this.emit('connected')
                this.wasEverConnected = true
            }
        }
    }
    private handleChatMessage = (msg: TextMessage) => {
        if(msg.channel_id !== this.curChannelId) return
        this.log.debug("chat message",  msg.message)
        this.emit('chatMessage', msg)
    }
    close() {
        if(!this.isCallActive) return
        this.isCallActive = false
        this.log.info("closing mumble")
        this.iceProxy.off('userList', this.handleUserList)
        this.iceProxy.off('message', this.handleChatMessage)
        this.process.exit()
    }
    sendMessage(text: string) {
        this.log.debug("sending chat message", {text})
        if(this.curChannelId === null) {
            this.log.error("can't send message, because channel_id is not known")
            return
        }
        this.iceProxy.sendMessage(this.curChannelId, text)
    }
}