import { serve } from 'bun'
import {Gauge, register} from "prom-client"
import config from './config'
import { IncomingCall } from "./IncomingCall"
import { OutgoingCall } from "./OutgoingCall"

type GenericCall = IncomingCall|OutgoingCall

const activeCalls = new Set<GenericCall>
const startTimes = new Map<GenericCall, number>

let totalCalls = 0
let totalIncomingTime = 0
let totalOutgoingTime = 0

const divideBy1000 = (i: number) => Math.round(i/1000)

const sumCallTime = (calls: GenericCall[]) => calls.reduce((sum, call) => {
    const start = startTimes.get(call)
    return start ? sum + (Date.now() - start) : sum
}, 0)

export function callStarted(call: GenericCall) {
    if(!config.metrics.enabled) return
    activeCalls.add(call)
    startTimes.set(call, Date.now())
    totalCalls++
}

export function callEnded(call: GenericCall) {
    if(!config.metrics.enabled) return

    activeCalls.delete(call)
    const start = startTimes.get(call)
    startTimes.delete(call)
    if(!start) return
    if(call instanceof IncomingCall) {
        totalIncomingTime += Date.now() - start
    } else {
        totalOutgoingTime += Date.now() - start
    }
}

if(config.metrics.enabled) {
    new Gauge({
        name: 'mumble_baresip_total_calls',
        help: "Total number of Calls ever happened",
        collect() {
            this.set(totalCalls)
        }
    })

    new Gauge({
        name: 'mumble_baresip_active_calls',
        help: "Current active calls",
        labelNames: ['direction'],
        collect() {
            const curIncomingCalls = Array.from(activeCalls.values()).filter(c => c instanceof IncomingCall)
            const curOutgoingCalls = Array.from(activeCalls.values()).filter(c => c instanceof OutgoingCall)
            this.set({ direction: "in" }, curIncomingCalls.length)
            this.set({ direction: "out" }, curOutgoingCalls.length)
        }
    })

    new Gauge({
        name: 'mumble_baresip_call_time',
        help: "Total time spent in calls",
        labelNames: ['direction'],
        collect() {
            const curIncomingCalls = Array.from(activeCalls.values()).filter(c => c instanceof IncomingCall)
            const curOutgoingCalls = Array.from(activeCalls.values()).filter(c => c instanceof OutgoingCall)
            this.set({ direction: "in" }, divideBy1000(totalIncomingTime + sumCallTime(curIncomingCalls)))
            this.set({ direction: "out" }, divideBy1000(totalOutgoingTime + sumCallTime(curOutgoingCalls)))
        }
    })

    serve({
        routes: {
            "/metrics": async (req) => {
                return new Response(await register.metrics())
            }
        },
        port: config.metrics.port,
        hostname: config.metrics.host
    })
}