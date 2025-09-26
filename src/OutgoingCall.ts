import { Baresip, SipConfig } from "./baresip/Baresip"
import { getLogger, Logger } from "./logger"
import { Mumble, MumbleOptions } from "./mumble/Mumble"
import { pipewireBridge } from "./pipewire"
import { obfuscateAndFormatNumber } from "./utils"
import * as messages from './messages'
import { BaresipCall } from "./baresip/BaresipCall"



export class OutgoingCall {
    baresip: Baresip
    baresipCall: BaresipCall|null = null
    mumble: Mumble 
    logger: Logger
    constructor(
        readonly mumbleConfig: MumbleOptions & { channel: string},
        readonly sipConfig: SipConfig,
        readonly number: string
    ) {
        this.logger = getLogger("OutgoingCall", number)
        this.logger.info(`calling ${number} in channel ${mumbleConfig.channel}`)
        this.baresip = new Baresip

        this.baresipConnect()

        this.mumble = new Mumble({
            ...this.mumbleConfig,
            username: obfuscateAndFormatNumber(number)
        })

        this.mumble.on("gone", () => {
            this.hangup()
        })
        this.mumble.on("chatMessage", this.onChatMessage)
        this.mumble.once("connected", () => {
            this.mumble?.sendMessage(messages.callStarted(number))
        })
    }
    private async baresipConnect() {
        try {
            await this.baresip.startProcess()
            await this.baresip.connectToServer(this.sipConfig, false)
            this.baresipCall = await this.baresip.call(this.number)

            // disable audio stats
            await this.baresip.ctrlTcp.command("statmode")

            this.baresipCall.on("closed", () => {
                this.logger.info("call ended")
                this.hangup()
            })
            pipewireBridge(this.baresipCall, this.mumble)
        } catch(err) {
            console.log(err)
            this.hangup()
        }
    }
    private onChatMessage = (text: string) => {
        if(text == '/hangup' || text.startsWith('/hangup ')) {
            this.logger.info("hangup/reject call")
            const number = text.slice('/hangup '.length).replace(/ /g, '')
            if(number && number !== this.number) return
            this.hangup()
        } else if (text.match(/^\/d [\d\*#]+$/)) {
            const digits = text.slice(3)
            this.baresip.dtmf(digits)
        } 
    }
    hangup() {
        this.baresipCall?.hangup()
        setTimeout(() => {
            // exit mumble with a small delay to avoid 
            // the audio stream being cut off
            this.mumble?.close()
        }, 400)
    }
}

