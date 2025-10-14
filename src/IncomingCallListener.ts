import EventEmitter from "node:events"
import { Baresip, SipConfig } from "./baresip/Baresip"
import { BaresipCall } from "./baresip/BaresipCall"
import { IncomingCall } from "./IncomingCall"
import { getLogger, Logger } from "./logger"
import { MumbleOptions } from "./mumble/Mumble"


export class IncomingCallListener extends EventEmitter {
    baresip: Baresip
    log: Logger
    curCalls = new Set<IncomingCall>
    constructor(
        readonly mumbleConfig: MumbleOptions,
        readonly sipConfig: SipConfig
    ) {
        super()
        this.log = getLogger("IncomingCallListener")
        this.log.info(`starting listener ${sipConfig.username}@${sipConfig.hostname} for channel ${mumbleConfig.channel}`)
        this.baresip = new Baresip
        this.baresip.on("incoming_call", this.onIncomingCall.bind(this))
        this.baresip.startProcess().then(() => {
            this.baresip.connectToServer(sipConfig)
        })
    }
    onIncomingCall(baresipCall: BaresipCall) {
        this.log.info(`imcoming call from ${baresipCall.number}...`)

        const call = new IncomingCall(this.mumbleConfig, baresipCall)
        this.curCalls.add(call)
        call.baresipCall.on("closed", () => {
            this.curCalls.delete(call)
        })
        this.emit('call', call)
    }
}

