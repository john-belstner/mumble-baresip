import EventEmitter from "node:events";
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os';
import { ChildProcess, spawn } from "node:child_process";
import { Database } from "bun:sqlite";
import config from "../config"


import mumbleSettings from './mumble_settings.json'
import { getLogger, Logger } from "../logger";

export interface MumbleOptions {
    host: string
    port?: number
    username?: string
    serverPassword?: string
    channel?: string
    serverDigest?: string
}
let i = 0
export class MumbleProcess extends EventEmitter {
    private path: string
    private process: ChildProcess
    pipewireApplicationName: string
    private log: Logger
    constructor(readonly mumbleConfig: MumbleOptions) {
        super()
        this.log = getLogger("mumble", mumbleConfig.username || "")

        // preparing required files
        this.path = fs.mkdtempSync(path.join(tmpdir(), 'mumble-'))
        this.createDataFiles()

        // composing mumble://-URL
        const url = new URL("mumble://")
        url.host = mumbleConfig.host
        url.username = mumbleConfig.username || "mumble-sip"
        if(mumbleConfig.serverPassword) url.password = mumbleConfig.serverPassword
        if(mumbleConfig.port) url.port = mumbleConfig.port.toString()
        if(mumbleConfig.channel) url.pathname = mumbleConfig.channel

        this.pipewireApplicationName = 'mumble'+(i++)

        // start process
        this.process = spawn(config.mumble_command, ['-m', '-jn', 'mumble-test1', url.toString()], {
            env: {
                // pass required env variables
                XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
                DISPLAY: process.env.DISPLAY,

                // per-instance unique identifier
                PIPEWIRE_PROPS: JSON.stringify({"application.name": this.pipewireApplicationName}),
                PIPEWIRE_AUTOCONNECT: "0",

                // hides the window
        		QT_QPA_PLATFORM: "vnc",

                // overwrite config & data directories
                XDG_CONFIG_HOME: this.path,
                XDG_DATA_HOME: this.path,
            },
            stdio: ['pipe', 'pipe', 'pipe']
        })

         this.process.stdout?.on('data', (data) => {
            const lines = data.toString().trim().split('\n')

            for(let line of lines) {
                if(!line) continue
                this.log.debug(`stdout | ${line}`)
            }
        });

        this.process.stderr?.on('data', (data) => {
            const lines = data.toString().trim().split('\n')
            for(let line of lines) {
                if(!line) continue
                this.log.debug(`stderr | ${line}`)
            }
        });

        this.process.on('close', (code) => {
            this.log.info(`mumble process exited with code ${code}`);
            fs.rmSync(this.path, { recursive: true, force: true })
        });
    }

    private createDataFiles() {
        this.log.debug("creating data directory at "+this.path)
        fs.mkdirSync(path.join(this.path, 'Mumble'))
        fs.mkdirSync(path.join(this.path, 'Mumble/Mumble'))
        fs.writeFileSync(
            path.join(this.path, 'Mumble/mumble_settings.json'),
            JSON.stringify(mumbleSettings),
            'utf-8'
        )
        if(this.mumbleConfig.serverDigest) {
            const db = new Database(path.join(this.path, 'Mumble/Mumble/mumble.sqlite'));
            db.run(fs.readFileSync(path.join(__dirname, 'base.sql'), 'utf-8'))

            // add certificate fingerprint to database
            // for avoiding an UI confirmation dialog 
            db.query("INSERT INTO cert (hostname, port, digest) VALUES ($hostname, $port, $digest)").run({
                $hostname: this.mumbleConfig.host,
                $port: this.mumbleConfig.port || 64738,
                $digest: this.mumbleConfig.serverDigest.replace(/:/g, '').toLowerCase()
            })
        }
    }
    exit() {
        this.log.info("stopping mumble...")
        this.process?.kill()
    }
}
