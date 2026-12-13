// uncomment the 'export importLoader = ...' line in index.ts to use this.

// import Module from 'node:module'
// import { Serializable } from 'node:worker_threads'
//
// const { register } = Module as {
//   register?: (
//     url: string | URL,
//     initData?: {
//       parentURL?: string
//       data?: Serializable
//       transferList?: Transferable[]
//     }
//   ) => void
// }
//
// register?.(new URL('./loader.js', import.meta.url))
//
// Or:
//
// import { MessagePort } from 'node:worker_threads'
// const { port1, port2 } = new MessagePort()
// register?.(new URL('./loader.js', import.meta.url), {
//   parentURL: import.meta.url,
//   data: {
//     some: 'init',
//     data: { port: port2 },
//     transferList: [port2],
//   }
// })
//
// Then you can pass messages to the loader thread over the ports.

// A namespace import, because newer node versions have no register(),
// and a named import of something that does not exist is a SyntaxError.
import * as Module from 'node:module'

// Newer node versions have no module.register() or --loader. A plugin
// that needs off-thread hooks can't work there; use the synchronous
// module.registerHooks() instead, which runs in this thread.
if (typeof Module.register !== 'function') {
  throw new Error(
    'This plugin needs module.register(), which this version of ' +
      'node does not have. Use module.registerHooks() instead.',
  )
}

// This is the main thread, do whatever setup needs to be done here.
// This triggers a call to initialize() to be run in the loader thread,
// which is defined in ./hooks.mts
//@ts-ignore - not yet in @types/node
Module.register(String(new URL('./loader.mjs', import.meta.url)), {
  parentURL: import.meta.url,
  // to communicate with loader thread, pass MessagePort as shown
  // in the comment above.
})
