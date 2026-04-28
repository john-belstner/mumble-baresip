import yaml from "js-yaml"
import fs from "node:fs"
import { LogLevel } from "signale-logger"

interface SipServerConfig {
    hostname: string
    port: number
    username: string
    password: string
}

interface BridgeConfig {
    channel: string
    sip_uri: string
    username?: string
}

interface Config {
    log_level: LogLevel
    mumble_chat_listener_binary: string
    mumble_client_binary: string
    baresip_command: string

    mumble: {
        host: string
        port: number
        serverPassword?: string
        insecureSkipVerify?: boolean
        accessTokens?: string[]
    }

    // Permanent bridge mode: each entry pins a Mumble channel to a SIP URI.
    sip_account: SipServerConfig
    bridges: BridgeConfig[]
    reconnect: {
        initial_delay_ms: number
        max_delay_ms: number
    }

    // Legacy PSTN gateway mode (sidelined; retained for re-enabling later).
    country_calling_code?: string
    ringtone?: string
    incoming_to_channel?: string
    incoming_sip_server?: SipServerConfig[]
    outgoing_sip_server?: SipServerConfig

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
if(!config.reconnect) config.reconnect = { initial_delay_ms: 1000, max_delay_ms: 30000 }

export default config