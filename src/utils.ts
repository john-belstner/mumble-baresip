import { parsePhoneNumberWithError } from "libphonenumber-js"
import config from './config'

export function formatNumber(number: string) {
    if(!number.match(/^[0\+]/)) return number
    const phoneNumber = parsePhoneNumberWithError(
        number.replace(/^00/, '+'),
        {
            defaultCallingCode: config.country_calling_code.toString().replace(/\+/, '')
        }
    )
    return phoneNumber.formatInternational()
}

export function obfuscateAndFormatNumber(number: string) {
    const formatted = formatNumber(number)
    if(number == formatted) return number
    const f = formatted.split(' ')
    const last = f[f.length-1]
    f[f.length-1] = '****'+last.slice(last.length-2)
    return f.join(' ')

}