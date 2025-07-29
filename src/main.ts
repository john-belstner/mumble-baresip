import config from "./config"
import { MumbleIceProxy } from "./mumble/MumbleIceProxy"
import { IncomingCallListener } from "./IncomingCallListener"
import { OutgoingCall } from "./OutgoingCall"

const mumbleIceProxy = new MumbleIceProxy(config.ice_proxy.ws_url, config.ice_proxy.token)
mumbleIceProxy.connect()

// start SIP listeners
const incomingListener: IncomingCallListener[] = []
for(const sipServer of config.incoming_sip_server){
    incomingListener.push(new IncomingCallListener(
        mumbleIceProxy,
        {
            ...config.mumble,
            channel: config.incoming_to_channel
        },
        sipServer
    ))
}

// watch for /call chat messages
mumbleIceProxy.on("message", (msg) => {
    if(msg.message.startsWith('/call ')) {
        let number = msg.message.slice('/call '.length)
        if(number[0] == "0" && number[1] !== "0") {
            number = config.country_calling_code + number.slice(0)
        }
        const channelName = msg.channel_name

        // start call
        const call = new OutgoingCall(
            mumbleIceProxy,
            {
                ...config.mumble,
                channel: channelName
            },
            config.outgoing_sip_server,
            number
        )
    }
})
