import signale from 'signale-logger'
import config from './config'

export function getLogger(...scopes: string[]) {
    return new signale.Signale({
        logLevel: config.log_level
    }).scope(...scopes)
    // return signale.scope(...scopes)
}

export type Logger = ReturnType<typeof getLogger>
