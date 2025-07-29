import { formatNumber } from "./utils"

const br = "<br>"
const b = (s: string) => `<b>${s}</b>`
const i = (s: string) => `<i>${s}</i>`
const li = (s: string) => `<li>${s}</li>`
const ul = (s: string[]) => `<ul>${s.map(s => li(s)).join('')}</ul>`

export function callIncoming(number: string) {
    return br+br +
        b("📞 Incoming call! " + formatNumber(number))+br+
        "Send either"+
        ul([
            `${i("/accept")} or ${i("/a")} to accept the call`,
            i("/reject")+" to reject it"
        ])
}

export function callAccepted() {
    return br+br +
        b("📞 call accepted")
        ul([
            i("/hangup")+" or kick the number from the server to end the call",
            "If multiple numbers are in the this channel, you can also "+i("!hangup NUMBER")
        ])
}

export function callStarted(number: string) {
    return br+br +
        b(`📞 calling ${formatNumber(number)} ...`)+
        ul([
            i("/hangup")+" or kick the number from the server to end the call",
            "If multiple numbers are in the this channel, you can also "+i("!hangup NUMBER"),
            `use ${i("/d NUMBERS")} to send DTMF codes (e.g. ${i("/d 3")} for simulating pressing the 3)`
        ])
}


