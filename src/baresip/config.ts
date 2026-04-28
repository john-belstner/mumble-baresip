import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os';


type BaresipOptions = {[key: string]: string|number|boolean}
const baseOptions: BaresipOptions = {
    sip_cafile:		"/etc/ssl/certs/ca-certificates.crt",
    sip_capath:		"/etc/ssl/certs",
    sip_tos:			160,
    call_local_timeout:	30,
    call_max_calls:		20,
    call_hold_other_calls:	false,
    call_accept:		false,
    audio_player:		"pipewire",
    audio_source:		"pipewire",
    audio_alert:		"pipewire",
    audio_level:		false,
    ausrc_format:		"s16",
    auplay_format:		"s16",
    auenc_format:		"s16",
    audec_format:		"s16",
    audio_buffer:		"20-160",		// ms
    audio_buffer_mode:	"fixed",		// fixed, adaptive
    audio_silence:		"-35.0",		// in [dB]
    audio_telev_pt:		101,		// payload type for telephone-event
    rtp_tos:			184,
    audio_jitter_buffer_type:	"fixed",		// off, fixed, adaptive
    audio_jitter_buffer_delay:	"5-10",		// (min. frames)-(max. packets)
    rtp_stats:		false,
    vumeter_stderr:		false,
    gtk_use_window:	false,
    module_path:		"/usr/lib/baresip/modules",
    statmode_default: false,
    ring_aufile: 'none',
}
// codec module load order = SDP offer order. Opus is intentionally omitted
// for compatibility with embedded clients (e.g. baresip 4.3) that may not
// have it built in. G.711 (PCMU/PCMA) and G.722 cover that case.
const modules = [
    'stdio.so',
    'g711.so',
    'g722.so',
    'auconv.so',
    'auresamp.so',
    'pipewire.so',
    'uuid.so',
    'stun.so',
    'turn.so',
    'ice.so',
    'ctrl_tcp.so'
]
const module_app = [
    'account.so',
    // 'contact.so',
    // 'debug_cmd.so',
    'menu.so',
    'netroam.so',
]



export function writeBaresipConfig(additionalOptions: BaresipOptions) {
    const configDirectory = fs.mkdtempSync(path.join(tmpdir(), 'baresip-'))
    let config = [] as string[]

    for(const [key, value] of Object.entries({...baseOptions, ...additionalOptions})) {
        if(typeof value == 'boolean') {
            config.push(`${key} ${value ? 'yes' : 'no'}`)
        } else {
            config.push(`${key} ${value}`)
        }
    }
    config.push(...modules.map(m => `module ${m}`))
    config.push(...module_app.map(m => `module_app ${m}`))

    fs.writeFileSync(path.join(configDirectory, 'config'), config.join('\n'), 'utf-8')

    return configDirectory
}

