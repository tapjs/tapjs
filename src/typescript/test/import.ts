// Both branches of the import script, on whatever node runs this test:
// node's module.register() decides whether ts-node's own import script
// can load, or the synchronous hooks are used instead.
import * as Module from 'node:module'
import t from 'tap'

const { TAP_TYPE_STRIP_ONLY } = process.env
t.teardown(() => {
  if (TAP_TYPE_STRIP_ONLY === undefined)
    delete process.env.TAP_TYPE_STRIP_ONLY
  else process.env.TAP_TYPE_STRIP_ONLY = TAP_TYPE_STRIP_ONLY
})

const load = async (register: unknown) => {
  delete process.env.TAP_TYPE_STRIP_ONLY
  let hooks = 0
  await t.mockImport('../dist/esm/import.mjs', {
    'node:module': t.createMock(Module, { register }),
    '@isaacs/ts-node-temp-fork-for-pr-2009/import': {},
    '../dist/esm/sync-hooks.mjs': {
      registerSyncHooks: () => hooks++,
    },
  })
  return hooks
}

t.equal(await load(() => {}), 0, 'with register: ts-node import script')
t.equal(await load(undefined), 1, 'no register: synchronous hooks')

process.env.TAP_TYPE_STRIP_ONLY = '1'
for (const register of [() => {}, undefined]) {
  await t.mockImport('../dist/esm/import.mjs', {
    'node:module': t.createMock(Module, { register }),
    '@isaacs/ts-node-temp-fork-for-pr-2009/import': {
      get default() {
        t.fail('type stripping only: no ts-node')
        return {}
      },
    },
    '../dist/esm/sync-hooks.mjs': {
      registerSyncHooks: () => t.fail('type stripping only: no hooks'),
    },
  })
}
