
import Ice
import os
import asyncio
import time
import json
from websockets.asyncio.server import serve, broadcast, CloseCode

AUTH_TOKEN = 'CHANGE_ME'

# Load up Murmur slice file into Ice
Ice.loadSlice('', ['-I' + Ice.getSliceDir(), os.path.join(os.path.dirname(os.path.realpath(__file__)), 'MumbleServer.ice')])
import MumbleServer

CLIENTS = set()


class ServerCallback(MumbleServer.ServerCallback):
    def __init__(self, server, adapter):
        MumbleServer.ServerCallback.__init__(self)
        self.server = server
    
    def userStateChanged(self, u, current=None):
        self._broadcast_user_list()
    
    def userDisconnected(self, u, current=None):
        self._broadcast_user_list()
            
    def userConnected(self, u, current=None):
        self._broadcast_user_list()

    def channelCreated(self, c, current=None): pass
    def channelRemoved(self, c, current=None): pass
    def channelStateChanged(self, c, current=None): pass

    def userTextMessage(self, user, textMessage, current=None):
        channel = self.server.getChannelState(textMessage.channels[0])
        broadcast(CLIENTS, json.dumps({
            'type': "userTextMessage",
            'user': user.name,
            'channel_id': textMessage.channels[0],
            'channel_name': channel.name,
            'message': textMessage.text
        }))

    def _broadcast_user_list(self):
        users = self.server.getUsers()
        channels = self.server.getChannels()
        output = []
        for index in users:
            user = users[index]
            output.append({
                'name': user.name,
                'channel_id': user.channel,
                'channel_name': channels[user.channel].name,
            })
        broadcast(CLIENTS, json.dumps({
            'type': "userList",
            'users': output
        }))

mumble_server = None

def start_mumble_ice():
    global mumble_server
    props = Ice.createProperties()
    props.setProperty("Ice.ImplicitContext", "Shared")
    props.setProperty('Ice.Default.EncodingVersion', '1.0')
    props.setProperty('Ice.Default.InvocationTimeout', str(30 * 1000))
    props.setProperty('Ice.MessageSizeMax', str(1024))
    idata = Ice.InitializationData()
    idata.properties = props

    # Create Ice connection
    ice = Ice.initialize(idata)
    proxy = ice.stringToProxy('Meta:tcp -h 127.0.0.1 -p 6502')
    try:
        meta = MumbleServer.MetaPrx.checkedCast(proxy)
    except Ice.ConnectionRefusedException:
        print("Failed to connect to the mumble ice server")
        return

    server = meta.getServer(0)

    adapter = ice.createObjectAdapterWithEndpoints('Callback.Client', 'tcp -h 127.0.0.1 ')
    adapter.activate()

    servercbprx = adapter.addWithUUID(ServerCallback(server, adapter))
    servercb = MumbleServer.ServerCallbackPrx.uncheckedCast(servercbprx)
    server.addCallback(servercb)
    mumble_server = server

async def handler(websocket):
    CLIENTS.add(websocket)
    try:
        token = await websocket.recv()
        if token != AUTH_TOKEN:
            await websocket.close(CloseCode.INTERNAL_ERROR, "authentication failed")
        else:
            async for message in websocket:
                msg = json.loads(message)
                mumble_server.sendMessageChannel(msg['channel_id'], False, msg['message'])
    finally:
        CLIENTS.remove(websocket)

async def main():
    mumble_server = start_mumble_ice()
    async with serve(handler, "127.0.0.1", 8765) as server:
        await server.serve_forever()

asyncio.run(main())