import config from "./config"
import { MumbleChatListener } from "./mumble/ChatListener"
import { IncomingCallListener } from "./IncomingCallListener"
import { OutgoingCall } from "./OutgoingCall"
import * as metrics from './metrics'
import { IncomingCall } from "./IncomingCall"

// start SIP listeners
const incomingListener: IncomingCallListener[] = []
for(const sipServer of config.incoming_sip_server){
    const listener = new IncomingCallListener(
        {
            ...config.mumble,
            channel: config.incoming_to_channel
        },
        sipServer
    )

    // metrics
    listener.on("call", (call: IncomingCall) => {
        metrics.callStarted(call)
        call.baresipCall.on("closed", () => metrics.callEnded(call))
    })
}

// watch for /call chat messages
const chatListener = new MumbleChatListener(config.mumble)
chatListener.on("message", (msg) => {
    if(msg.message.startsWith('/call ')) {
        let number = msg.message.slice('/call '.length)
        if(number[0] == "0" && number[1] !== "0") {
            number = config.country_calling_code + number.slice(0)
        }

        // start call
        const call = new OutgoingCall(
            {
                ...config.mumble,
                channel: msg.channel
            },
            config.outgoing_sip_server,
            number
        )

        // metrics
        metrics.callStarted(call)
        call.mumble.on("gone", () => {
            metrics.callEnded(call)
        })
    }
})
