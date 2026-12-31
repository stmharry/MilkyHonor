import { VERSION } from '../src/net/protocol.ts'
declare const __REVISION__: string
declare const __RELEASE__: string

export const release = { version: __RELEASE__, revision: __REVISION__, protocol: VERSION }
