import yaml from "js-yaml"
import fs from "node:fs"
import { LogLevel } from "signale-logger"

interface SipServerConfig {
    hostname: string
    port: number
    username: string
    password: string
}
interface Config {
    country_calling_code: string
    log_level: LogLevel
    mumble_chat_listener_binary: string
    mumble_client_binary: string
    baresip_command: string

    ringtone: string

    mumble: {
        host: string
        port: number
        serverPassword?: string
        insecureSkipVerify?: boolean
        accessTokens?: string[]
    }

    incoming_to_channel: string
    incoming_sip_server: SipServerConfig[]
    outgoing_sip_server: SipServerConfig

    metrics: {
        enabled: boolean
        port: number
        host: string
    }
}

const config = yaml.load(fs.readFileSync("config.yaml", "utf-8")) as Config

// populate default values
if(!config.mumble_client_binary) config.mumble_client_binary = "mumble-client/mumble-client"
if(!config.mumble_chat_listener_binary) config.mumble_chat_listener_binary = "mumble-chat-listener/mumble-chat-listener"
if(!config.baresip_command) config.baresip_command = "baresip"
if(!config.metrics?.enabled) config.metrics = { enabled: false, port: 0, host: '' }

export default config