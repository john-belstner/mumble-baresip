import EventEmitter from "node:events"
import { getPipewirePortsByNodeId } from "../pipewire"
import { Baresip } from "./Baresip"

export class BaresipCall extends EventEmitter {
    isCallActive = true
    captureNodeId: number
    playbackNodeId: number
    constructor(readonly baresip: Baresip, readonly id: string, readonly number: string) {
        super()
        this.on("closed", () => {
            this.isCallActive = false
        })
    }
    async accept() {
        await this.baresip.ctrlTcp.command("accept", this.id)

        // disable audio stats
        await this.baresip.ctrlTcp.command("statmode")
    }
    async hangup() {
        if(!this.isCallActive) return
        this.isCallActive = false
        try {
            await this.baresip.ctrlTcp.command("hangup", this.id)
        } catch(err) {
            console.error(err)
        }
    }
    async getPipewirePorts(): Promise<{capture: number[], playback: number[]}> {
        return getPipewirePortsByNodeId(this.captureNodeId, this.playbackNodeId)
    }
}