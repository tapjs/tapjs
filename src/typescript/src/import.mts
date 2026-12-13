import * as Module from 'node:module'

const stripOnly = process.env.TAP_TYPE_STRIP_ONLY === '1'
if (!stripOnly) {
  if (typeof Module.register === 'function') {
    //@ts-ignore
    await import('@isaacs/ts-node-temp-fork-for-pr-2009/import')
  } else {
    // module.register() was removed, and the fork's import.mjs needs it
    const { registerSyncHooks } = await import('./sync-hooks.mjs')
    registerSyncHooks()
  }
}
