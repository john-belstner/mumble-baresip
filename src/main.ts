import config from "./config"
import { PermanentBridge } from "./PermanentBridge"

if (!config.bridges?.length) {
    console.error("config.yaml: no bridges defined")
    process.exit(1)
}

const usernames = new Set<string>()
const bridges: PermanentBridge[] = []

for (const b of config.bridges) {
    const username = b.username ?? b.channel
    if (usernames.has(username)) {
        console.error(`bridge username "${username}" is not unique. set bridges[].username explicitly.`)
        process.exit(1)
    }
    usernames.add(username)

    const bridge = new PermanentBridge(
        { ...config.mumble, channel: b.channel, username },
        config.sip_account,
        b.sip_uri,
        config.reconnect,
    )
    bridge.start()
    bridges.push(bridge)
}

const shutdown = async () => {
    console.log("shutting down...")
    await Promise.all(bridges.map(b => b.close()))
    process.exit(0)
}
process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)
