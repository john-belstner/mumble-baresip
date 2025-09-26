import { exec, spawn } from "child_process";
import util from 'node:util'
import { Convert, MediaCategory, PipewireItemType } from "./types";
import { BaresipCall } from "../baresip/BaresipCall";
import type { Mumble } from "../mumble/Mumble";
import { getLogger } from "../logger";


const logger = getLogger("pipewire")
const execPromisifed = util.promisify(exec)

export async function getPipewireDump() {
    const { stdout, stderr } = await execPromisifed('pw-dump');
    return Convert.toPipewireItems(stdout.trim())
}

interface callbackData {
    id: number
    mediaName: 'baresip-capture'|'baresip-playback'
} 

export async function watchForNewPipewireNodes(applicationName: string, callback: (body: callbackData) => void) {
    const knownNodeIds = new Set<number>
    const ps = spawn("pw-dump", ["-m", "--color=never"])

    let stdoutBuf = "";
    ps.stdout.on("data", (data) => {
      const dataStr: string = "\n" + data.toString()

      stdoutBuf += dataStr

      let openBracketIndex = stdoutBuf.indexOf("\n[")
      let closingBracketIndex = stdoutBuf.indexOf("\n]")

      // the node process will buffer the output data and give it to us in chunks.
      // we need to figure out when we have a full chunk of JSON that we are able
      // to parse and emit to the output stream. I think there's a way of disabling
      // the buffering but this solution seems to work fine
      while (openBracketIndex !== -1 && closingBracketIndex !== -1) {
        const data = stdoutBuf
          .slice(openBracketIndex, closingBracketIndex + 2)
          .replace(/\r?\n/g, "")

        try {
          for(const el of JSON.parse(data)) {
            if(el.type !== PipewireItemType.PipeWireInterfaceNode) continue
            if(el.info?.props["application.name"] !== applicationName) continue
            if(knownNodeIds.has(el.id)) continue
            callback({
                id: el.id,
                mediaName: el.info.props["media.name"]
            })
            knownNodeIds.add(el.id)
          }
        } catch (e) {
          console.error(e)

          if (e instanceof Error) {
            const [match, position] =
              e.message.match(/at position (\d+)/) ?? []
            if (match !== undefined) {
              const pos = Number(position)
              const dataSlice = data
                .slice(pos - 100, pos + 100)
                .replace(/\r?\n/g, "<CR>")
              console.error(`[[[${dataSlice}]]]`)
            }
          }

          break;
        }

        stdoutBuf =
          stdoutBuf.slice(0, openBracketIndex) +
          stdoutBuf.slice(closingBracketIndex + 2)

        // try not to let newlines accumulate
        if (stdoutBuf.trim().length === 0) {
          stdoutBuf = ""
          break
        }

        openBracketIndex = stdoutBuf.indexOf("\n[")
        closingBracketIndex = stdoutBuf.indexOf("\n]")
      }
    })
}

export async function getPipewirePortsByNodeId(captureId: number, playbackId: number): Promise<{capture: number[], playback: number[]}> {
    const dump = await getPipewireDump()
    const capturePorts = dump.filter(i => 
        i.type == PipewireItemType.PipeWireInterfacePort &&
        i.info?.props["node.id"] === captureId &&
        !i.info?.props["port.monitor"]
    )
    const playbackPorts = dump.filter(i => 
        i.type == PipewireItemType.PipeWireInterfacePort &&
        i.info?.props["node.id"] == playbackId
    )

    return {
        capture: capturePorts.map(i => i.id),
        playback: playbackPorts.map(i => i.id)
    }
}

export async function getPipewirePortsByName(applicationName: string): Promise<{capture: number[], playback: number[]}> {
    const dump = await getPipewireDump()

    const nodeCapture = dump.find(i => 
        i.type == PipewireItemType.PipeWireInterfaceNode && 
        i.info?.props["application.name"] == applicationName &&
        i.info?.props["media.category"] == MediaCategory.Capture
    )
    const nodePlayback = dump.find(i => 
        i.type == PipewireItemType.PipeWireInterfaceNode && 
        i.info?.props["application.name"] == applicationName &&
        i.info?.props["media.category"] == MediaCategory.Playback
    )
    const capturePorts = nodeCapture ? dump.filter(i => 
        i.type == PipewireItemType.PipeWireInterfacePort &&
        i.info?.props["node.id"] === nodeCapture?.id &&
        !i.info?.props["port.monitor"]
    ) : []
    const playbackPorts = nodePlayback ? dump.filter(i => 
        i.type == PipewireItemType.PipeWireInterfacePort &&
        i.info?.props["node.id"] == nodePlayback?.id
    ) : []

    return {
        capture: capturePorts.map(i => i.id),
        playback: playbackPorts.map(i => i.id)
    }
}

const LINK_TIMEOUT = 30*1000
export async function pipewireBridge(baresip: BaresipCall, mumble: Mumble) {
    const start = Date.now()
    let baresipMumbleConnected = false
    let mumbleBaresipConnected = false
    while(baresip.isCallActive && mumble.isCallActive && Date.now() < start+LINK_TIMEOUT) {
        const mumblePorts = await mumble.getPipewirePorts()
        const baresipPorts = await baresip.getPipewirePorts()

        if(!mumbleBaresipConnected && mumblePorts.playback.length && baresipPorts.capture.length) {
            logger.info("connecting mumble -> baresip")
            await pipewireLinks(mumblePorts.playback, baresipPorts.capture)
            mumbleBaresipConnected = true

            // after accepting a call baresip might have
            // lost existing links. readding them
            baresipMumbleConnected = false
        }

        if(!baresipMumbleConnected && baresipPorts.playback.length && mumblePorts.capture.length) {
            logger.info("connecting baresip -> mumble")
            await pipewireLinks(baresipPorts.playback, mumblePorts.capture)
            baresipMumbleConnected = true            
        }

        if(mumbleBaresipConnected && baresipMumbleConnected) {
            // done
            return
        } else {
            // try again in a few seconds 
            await new Promise((resolve) => setTimeout(resolve, 200))
        }
    }
    logger.error('Error while linking pipewire nodes: Timeout orcurred or nodes were down too quickly')
}

export async function pipewireLinks(fromIds: number[], toIds: number[]) {
    if(fromIds.length >=2 && toIds.length >=2) {
        // stereo
        await Promise.all([
            pipewireLink(fromIds[0], toIds[0]),
            pipewireLink(fromIds[1], toIds[1])
        ])
    } else if(fromIds.length == 1 && toIds.length >= 2) {
        // mono to stereo
        await Promise.all([
            pipewireLink(fromIds[0], toIds[0]),
            pipewireLink(fromIds[0], toIds[1])
        ])
    } else if(fromIds.length >= 2 && toIds.length == 1) {
        // stereo to mono
        await Promise.all([
            pipewireLink(fromIds[0], toIds[0]),
            pipewireLink(fromIds[1], toIds[0])
        ])
    } else {
        // mono
        await pipewireLink(fromIds[0], toIds[0])
    }
}

export async function pipewireLink(fromId: number, toId: number) {
    logger.debug(`pw-link ${fromId} ${toId}`)
    const { stdout, stderr } = await execPromisifed(`pw-link ${fromId} ${toId}`, {
        env: {
            XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
        }
    });
    if(stdout || stderr) logger.debug({ stdout, stderr})
}