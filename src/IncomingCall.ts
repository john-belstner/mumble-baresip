import { BaresipCall } from "./baresip/BaresipCall"
import { getLogger, Logger } from "./logger"
import { Mumble, MumbleOptions } from "./mumble/Mumble"
import { pipewireBridge, pipewireLink } from "./pipewire"
import { obfuscateAndFormatNumber } from "./utils"
import * as messages from "./messages"
import { startRinging } from "./ringing"
import config from "./config"

export class IncomingCall {
    mumble: Mumble
    log: Logger
    obfuscatedNumber: string
    stopRinging: () => void = () => {}
    constructor(mumbleConfig: MumbleOptions, readonly baresipCall: BaresipCall) {
        this.log = getLogger("IncomingCall", baresipCall.number)
        this.obfuscatedNumber = obfuscateAndFormatNumber(baresipCall.number)
        const username = this.obfuscatedNumber + ' (incoming)'
        this.mumble = new Mumble({
            ...mumbleConfig,
            username
        })
        this.mumble.on("gone", () => {
            this.log.info("mumble process gone. hanging up SIP call, if still open")
            baresipCall.hangup()
            this.stopRinging()
        })

        this.mumble.on("chatMessage", this.onChatMessage)
        this.mumble.once("connected", async () => {
            this.mumble?.sendMessage(messages.callIncoming(baresipCall.number))

            // play ringtone in mumble
            const mumblePorts = await this.mumble.getPipewirePorts()
            this.stopRinging = await startRinging(config.ringtone, mumblePorts.capture[0])
        })

        baresipCall.on("closed", () =>{
            this.log.info("call ended")
            this.mumble.sendMessage("call ended")
            this.hangup()
        })
        pipewireBridge(this.baresipCall, this.mumble)
    }
    onChatMessage = async (text: string) => {
        try {
            if(text == '/a' || text == '/accept') {
                this.log.info("accepting call")
                this.mumble.sendMessage(messages.callAccepted())
                this.stopRinging()
                await this.baresipCall.accept()
            } else if(
                text == '/reject' ||
                text == '/hangup' ||
                text.startsWith('/hangup')
            ) {
                this.log.info("hangup/reject call")
                const number = text.slice('/hangup '.length).replace(/ /g, '')
                if(number && number !== this.baresipCall.number && number !== this.obfuscatedNumber) return
                await this.hangup()
            }
        } catch(err) {
            this.log.error(err)
        }
    }
    async hangup() {
        this.mumble.close()
        this.baresipCall.hangup()
        this.stopRinging()
    }
}
