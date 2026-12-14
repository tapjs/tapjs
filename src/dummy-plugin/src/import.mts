// namespace import: newer node versions have no register()
import * as Module from 'node:module'
Object.assign(globalThis, { DUMMY_PLUGIN_LOADED: true })
Module.register?.(String(new URL('./loader.mjs', import.meta.url)))
