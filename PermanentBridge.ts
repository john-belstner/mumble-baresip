import { Baresip, SipConfig } from "./baresip/Baresip"
import { BaresipCall } from "./baresip/BaresipCall"
import { Mumble, MumbleOptions } from "./mumble/Mumble"
import { pipewireBridge } from "./pipewire"
import { getLogger, Logger } from "./logger"

export interface ReconnectConfig {
    initial_delay_ms: number
    max_delay_ms: number
}

export class PermanentBridge {
    log: Logger
    private mumble: Mumble | null = null
    private baresip: Baresip | null = null
    private call: BaresipCall | null = null
    private closed = false
    private reconnecting = false
    private currentDelay: number

    constructor(
        readonly mumbleConfig: MumbleOptions & { channel: string, username: string },
        readonly sipAccount: SipConfig,
        readonly sipUri: string,
        readonly reconnect: ReconnectConfig,
    ) {
        this.log = getLogger("bridge", mumbleConfig.channel)
        this.currentDelay = reconnect.initial_delay_ms
    }

    start() {
        this.establish()
    }

    async close() {
        this.closed = true
        await this.teardown()
    }

    private async establish() {
        if (this.closed) return
        this.log.info(`establishing: channel "${this.mumbleConfig.channel}" <-> ${this.sipUri}`)
        try {
            this.mumble = new Mumble(this.mumbleConfig)
            await new Promise<void>((resolve, reject) => {
                this.mumble!.once("connected", resolve)
                this.mumble!.once("gone", () => reject(new Error("mumble process exited before connect")))
            })

            this.baresip = new Baresip()
            await this.baresip.startProcess()
            await this.baresip.connectToServer(this.sipAccount, false)
            this.call = await this.baresip.call(this.sipUri)
            await this.baresip.ctrlTcp.command("statmode")

            pipewireBridge(this.call, this.mumble)

            this.log.info("bridge established")
            this.currentDelay = this.reconnect.initial_delay_ms

            this.call.once("closed", () => this.onLegFailed("sip call closed"))
            this.mumble.once("gone", () => this.onLegFailed("mumble process exited"))
        } catch (err) {
            this.log.error("failed to establish bridge:", err)
            this.scheduleReconnect()
        }
    }

    private onLegFailed(cause: string) {
        if (this.closed || this.reconnecting) return
        this.log.warn(`bridge leg down: ${cause}`)
        this.scheduleReconnect()
    }

    private async scheduleReconnect() {
        if (this.closed || this.reconnecting) return
        this.reconnecting = true

        await this.teardown()

        const delay = this.currentDelay
        this.currentDelay = Math.min(delay * 2, this.reconnect.max_delay_ms)
        this.log.info(`reconnecting in ${delay}ms`)

        setTimeout(() => {
            this.reconnecting = false
            this.establish()
        }, delay)
    }

    private async teardown() {
        const call = this.call; this.call = null
        const mumble = this.mumble; this.mumble = null
        const baresip = this.baresip; this.baresip = null

        if (call) {
            try { await call.hangup() } catch (err) { this.log.debug("hangup error:", err) }
        }
        if (mumble) {
            try { mumble.close() } catch (err) { this.log.debug("mumble close error:", err) }
        }
        if (baresip) {
            try { baresip.ctrlTcp.close() } catch (err) { this.log.debug("ctrlTcp close error:", err) }
            try { baresip.process?.kill() } catch (err) { this.log.debug("baresip kill error:", err) }
        }
    }
}
