import { Baresip, SipConfig } from "./baresip/Baresip"
import { getLogger, Logger } from "./logger"
import { Mumble } from "./mumble/Mumble"
import { MumbleIceProxy } from "./mumble/MumbleIceProxy"
import { MumbleOptions } from "./mumble/MumbleProcess"
import { pipewireBridge } from "./pipewire"
import { obfuscateAndFormatNumber } from "./utils"
import * as messages from "./messages"


export class IncomingCallListener {
    baresip: Baresip
    mumble: Mumble|null = null
    curIncomingNumber: string|null = null
    log: Logger
    constructor(
        readonly mumbleIceProxy: MumbleIceProxy,
        readonly mumbleConfig: MumbleOptions,
        readonly sipConfig: SipConfig
    ) {
        this.log = getLogger("IncomingCallListener")
        this.log.info(`starting listener ${sipConfig.username}@${sipConfig.hostname} for channel ${mumbleConfig.channel}`)
        this.baresip = new Baresip
        this.baresip.on("incoming_call", this.onIncomingCall.bind(this))
        this.baresip.on("call_ended", this.onCallEnd.bind(this))
        this.baresip.on("call_timeout", this.onCallTimeout.bind(this))
        this.baresip.startProcess().then(() => {
            this.baresip.connectToServer(sipConfig)
        })
    }
    onIncomingCall(number: string) {
        this.log.info(`imcoming call from ${number}...`)
        this.curIncomingNumber = number
        const username = obfuscateAndFormatNumber(number) + ' (incoming)'
        
        this.mumble = new Mumble({
            ...this.mumbleConfig,
            username
        }, this.mumbleIceProxy)
        this.mumble.on("gone", () => {
            this.log.info("mumble process gone. hanging up SIP call")
            this.hangup()
        })
        this.mumble.on("chatMessage", (msg) => this.onChatMessage(msg.message))
        this.mumble.once("connected", () => {
            this.mumble?.sendMessage(messages.callIncoming(number))
        })

        pipewireBridge(this.baresip, this.mumble)
    }
    onCallEnd() {
        this.log.info("call got ended. Most likely by the other party")
        this.hangup()
    }
    onCallTimeout() {
        this.log.info("call timeout. not accepted?")
        this.mumble?.sendMessage("call timeout")
        this.hangup()
    }
    onChatMessage(text: string) {
        if(text == '/a' || text == '/accept') {
            this.log.info("accepting call")
            this.mumble?.sendMessage(messages.callAccepted())
            this.baresip.accept()
        } else if(
            text == '/reject' ||
            text == '/hangup' ||
            text.startsWith('/hangup ')
        ) {
            this.log.info("hangup/reject call")
            const number = text.slice('/hangup '.length).replace(/ /g, '')
            if(number && number !== this.curIncomingNumber) return
            this.hangup()
        }
    }
    hangup() {
        this.mumble?.close()
        this.baresip.hangup()
        this.mumble = null
        this.curIncomingNumber = null
    }
}

