package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/stieneee/gumble/gumble"
	"github.com/stieneee/gumble/gumble/proto/MumbleProto"
	"github.com/stieneee/gumble/gumbleutil"

	// register opus, so that the mumble server doesn't
	// fall back to CELT on client connect
	_ "github.com/stieneee/gumble/opus"
)

func main() {
	accessTokens := flag.String("access-tokens", "", "comma seperated list of access tokens")

	gumbleutil.Main(gumbleutil.AutoBitrate, gumbleutil.Listener{
		Connect: func(e *gumble.ConnectEvent) {
			e.Client.Self.SetSelfMuted(true)
			e.Client.Self.SetSelfDeafened(true)
			e.Client.Self.SetMuted(true)
			e.Client.Self.SetDeafened(true)

			// sending access tokens
			if len(*accessTokens) > 1 {
				var tokens gumble.AccessTokens = strings.Split(*accessTokens, ",")
				e.Client.Send(tokens)
			}

			go func() {
				time.Sleep(1 * time.Second)

				// listen to all other channels
				// so that we recieve their chat messages
				channelIds := []uint32{}
				for _, channel := range e.Client.Channels {
					if channel.ID == e.Client.Self.Channel.ID {
						continue
					}
					channelIds = append(channelIds, channel.ID)
				}
				packet := MumbleProto.UserState{
					Session:             &e.Client.Self.Session,
					ListeningChannelAdd: channelIds,
				}
				e.Client.Conn.WriteProto(&packet)
			}()

		},
		TextMessage: func(e *gumble.TextMessageEvent) {
			if strings.Contains(e.Message, "Opus codec") {
				return
			}
			msg := map[string]any{
				"event":   "textMessage",
				"channel": e.Channels[0].Name,
				"user":    e.Sender.Name,
				"message": e.Message,
			}
			if err := json.NewEncoder(os.Stdout).Encode(msg); err != nil {
				fmt.Println(err)
			}
		},
	})
}
