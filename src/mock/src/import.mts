import { MessageChannel } from 'node:worker_threads'
import { MockService } from './mock-service.js'
import { registerHooks } from '@tapjs/core'
// namespace import, because Module.register() is being removed from node
// (nodejs/node#67090, in nightlies as of v28.0.0-nightly20261212a8b5a64b24)
// and a missing named export is a SyntaxError.
import * as Module from 'node:module'

if (registerHooks) {
  // instantiate MockService, and create load/resolve sync hooks that
  // use the service directly, not through a client.
  registerHooks({
    load(url, context, nextLoad) {
      const source = MockService.load({
        action: 'load',
        url,
      })
      return source ?
          {
            format: 'module',
            source,
            shortCircuit: true,
          }
        : nextLoad(url, context)
    },
    resolve(url, context, nextResolve) {
      const { parentURL } = context
      if (!parentURL) return nextResolve(url, context)

      const response = MockService.resolve({
        action: 'resolve',
        url,
        parentURL,
      })

      return response ?
          {
            url: response,
            shortCircuit: true,
          }
        : nextResolve(url, context)
    },
  })
} else {
  const { port1, port2 } = new MessageChannel()
  MockService.listen(port1)
  Module.register(String(new URL('./loader.mjs', import.meta.url)), {
    parentURL: import.meta.url,
    data: { port: port2 },
    transferList: [port2],
  })
}
