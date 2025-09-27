import { spawn } from "node:child_process"
import { getPipewirePortsByName, pipewireLink } from "./pipewire"

let i = 0

export async function startRinging(ringtoneFile: string, capturePort: number) {
    const applicationName = "ring"+(i++)
    const ps = spawn("ffplay", ["-loop", "-1", ringtoneFile, "-autoexit", "-nodisp", "-loglevel", "error"], {
        env: {
            PIPEWIRE_PROPS: JSON.stringify({"application.name": applicationName}),
            XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
            PIPEWIRE_AUTOCONNECT: "0"
        },
    })
    ps.stderr.pipe(process.stdout)

    ps.on("close", (code) => {
        if(code) {
            console.log("ringtone exited with code "+code)
        }
    })

    let ffplayPort = 0    
    while(!ffplayPort) {
        const ringPorts = await getPipewirePortsByName(applicationName)
        if(ringPorts.playback.length) ffplayPort = ringPorts.playback[0]
    }

    await pipewireLink(ffplayPort, capturePort)

    return () => {
        ps.kill()
    }
}


