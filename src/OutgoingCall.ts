import { Baresip, SipConfig } from "./baresip/Baresip"
import { getLogger, Logger } from "./logger"
import { Mumble } from "./mumble/Mumble"
import { MumbleIceProxy } from "./mumble/MumbleIceProxy"
import { MumbleOptions } from "./mumble/MumbleProcess"
import { pipewireBridge } from "./pipewire"
import { obfuscateAndFormatNumber } from "./utils"
import * as messages from './messages'



export class OutgoingCall {
    baresip: Baresip
    mumble: Mumble 
    logger: Logger
    constructor(
        readonly mumbleIceProxy: MumbleIceProxy,
        readonly mumbleConfig: MumbleOptions & { channel: string},
        readonly sipConfig: SipConfig,
        readonly number: string
    ) {
        this.logger = getLogger("OutgoingCall", number)
        this.logger.info(`calling ${number} in channel ${mumbleConfig.channel}`)
        this.baresip = new Baresip
        this.baresip.on("call_ended", this.onCallEnd)
        this.baresip.on("call_timeout", this.onCallTimeout)
        this.baresipConnect()

        this.mumble = new Mumble({
            ...this.mumbleConfig,
            username: obfuscateAndFormatNumber(number)
        }, this.mumbleIceProxy)

        this.mumble.on("gone", () => {
            this.hangup()
        })
        this.mumble.on("chatMessage", (msg) => this.onChatMessage(msg.message))
        this.mumble.once("connected", () => {
            this.mumble?.sendMessage(messages.callStarted(number))
        })
    }
    private async baresipConnect() {
        try {
            await this.baresip.startProcess()
            await this.baresip.connectToServer(this.sipConfig, false)
            this.baresip.call(this.number)
            pipewireBridge(this.baresip, this.mumble)
        } catch(err) {
            console.log(err)
        }
    }
    private onCallEnd = () => {
        this.logger.info('call ended')
        this.hangup()
    }
    private onCallTimeout = () => {
        this.logger.info('call timeout')
        this.mumble?.sendMessage("call timeout")
        this.hangup()
    }
    private onChatMessage = (text: string) => {
        if(text == '/hangup' || text.startsWith('/hangup ')) {
            this.logger.info("hangup/reject call")
            const number = text.slice('/hangup '.length).replace(/ /g, '')
            if(number && number !== this.number) return
            this.hangup()
        } else if (text.match(/^!d [\d\*#]+$/)) {
            const digits = text.slice(3)
            this.baresip.dtmf(digits)
        } 
    }
    hangup() {
        this.baresip.hangup()
        setTimeout(() => {
            // exit mumble with a small delay to avoid 
            // the audio stream being cut off
            this.mumble?.close()
        }, 400)
    }
}

