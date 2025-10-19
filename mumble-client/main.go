package main

import (
	"bufio"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"strings"

	"github.com/stieneee/gumble/gumble"
	"github.com/stieneee/gumble/gumbleutil"
	_ "github.com/stieneee/gumble/opus"
)

func printJson(res map[string]any) {
	if err := json.NewEncoder(os.Stdout).Encode(res); err != nil {
		panic(err)
	}
}

// declaring a struct
type Command struct {
	// defining struct variables
	Action  string
	Content string
}

func main() {

	pipewireName := flag.String("pipewire-name", "mumble-client", "application.name of pipewire client")
	accessTokens := flag.String("access-tokens", "", "comma seperated list of access tokens")
	channel := flag.String("channel", "", "channel to join")

	gumbleutil.Main(gumbleutil.AutoBitrate, gumbleutil.Listener{
		Connect: func(e *gumble.ConnectEvent) {
			// sending access tokens
			if len(*accessTokens) > 1 {
				var tokens gumble.AccessTokens = strings.Split(*accessTokens, ",")
				e.Client.Send(tokens)
			}

			targetChannel := e.Client.Channels.Find(*channel)
			if targetChannel != nil {
				e.Client.Self.Move(targetChannel)
				// already set this value, so that chat messages sent
				// in the same moment arrive at the correct channel
				e.Client.Self.Channel = targetChannel
			}

			if stream, err := CreateStream(e.Client, *pipewireName); err != nil {
				fmt.Fprintf(os.Stderr, "Stream open error (%s)\n", err)
				os.Exit(1)
			} else {
				stream.StartSource()
			}

			go func() {
				// listen to commands from stdin
				scanner := bufio.NewScanner(os.Stdin)

				var command Command
				for scanner.Scan() {
					line := scanner.Text()
					if len(line) == 0 {
						continue
					}
					err := json.Unmarshal([]byte(line), &command)
					if err != nil {
						continue
					}
					if command.Action == "sendMessage" && len(command.Content) > 0 {
						textmessage := gumble.TextMessage{
							Channels: []*gumble.Channel{
								e.Client.Self.Channel,
							},
							Message: command.Content,
						}
						e.Client.Send(&textmessage)
					}
				}
			}()
			printJson(map[string]any{
				"event": "connected",
			})
		},
		TextMessage: func(e *gumble.TextMessageEvent) {
			printJson(map[string]any{
				"event":   "textMessage",
				"user":    e.Sender.Name,
				"message": e.Message,
			})
		},
		Disconnect: func(e *gumble.DisconnectEvent) {
			printJson(map[string]any{
				"event":  "disconnected",
				"reason": e.Type,
			})
			os.Exit(0)
		},
	})
}
