import { LoadedConfig } from '@tapjs/config'
import t from 'tap'

const mocks = {
  '@tapjs/test': {
    importLoaders: ['blah/import'],
    loaders: ['no-import/loader'],
    loaderFallbacks: ['blah/loader', 'no-import/loader'],
    execArgv: () => [],
  },
}

const mocksNoImport = {
  '@tapjs/test': {
    importLoaders: ['blah/import'],
    loaders: ['no-import/loader'],
    loaderFallbacks: ['blah/loader', 'no-import/loader'],
    execArgv: () => [],
  },
  module: {
    register: null,
  },
}

const mocksAllImport = {
  '@tapjs/test': {
    importLoaders: ['blah/import', 'has-import/import'],
    loaders: [],
    loaderFallbacks: ['blah/loader', 'has-import/loader'],
    execArgv: () => [],
  },
}

t.mockAll({
  'resolve-import/resolve-import-sync': {
    resolveImportSync: (s: string) => new URL(s, 'file://path/to/'),
  },
  module: {
    register: () => {},
  },
})

t.test('mix of loaders and imports', async t => {
  const { testArgv } = await t.mockImport<
    typeof import('../dist/esm/test-argv.js')
  >('../dist/esm/test-argv.js', mocks)
  t.strictSame(testArgv({ get: () => {} } as unknown as LoadedConfig), [
    '--import=file://path/to/blah/import',
    '--loader=file://path/to/no-import/loader',
    '--no-warnings',
    '--enable-source-maps',
    '--import=file://path/to/@tapjs/processinfo/import',
  ])
})

t.test('with --node-arg', async t => {
  const { testArgv, nodeOptions } = await t.mockImport<
    typeof import('../dist/esm/test-argv.js')
  >('../dist/esm/test-argv.js', mocks)
  t.strictSame(
    testArgv({ get: () => ['a', 'b'] } as unknown as LoadedConfig),
    [
      '--import=file://path/to/blah/import',
      '--loader=file://path/to/no-import/loader',
      '--no-warnings',
      '--enable-source-maps',
      '--import=file://path/to/@tapjs/processinfo/import',
      'a',
      'b',
    ],
  )

  const expectOptions =
    /"--import=file:\/\/path\/to\/blah\/import" "--loader=file:\/\/path\/to\/no-import\/loader" "--no-warnings" "--import=file:\/\/path\/to\/@tapjs\/processinfo\/import"$/
  t.test('nodeOptions with existing NODE_OPTIONS', async t => {
    t.intercept(process, 'env', { value: { NODE_OPTIONS: '--foo=bar' } })
    const no = nodeOptions({ values: {} } as unknown as LoadedConfig)
    t.match(no, /--foo=bar/)
    t.match(no, expectOptions)
  })
  t.test('nodeOptions withOut existing NODE_OPTIONS', async t => {
    t.intercept(process, 'env', { value: {} })
    const no = nodeOptions({ values: {} } as unknown as LoadedConfig)
    t.notMatch(no, /--foo=bar/)
    t.match(no, expectOptions)
  })
})

t.test('all imports, no loader', async t => {
  const { testArgv } = await t.mockImport<
    typeof import('../dist/esm/test-argv.js')
  >('../dist/esm/test-argv.js', mocksAllImport)
  t.strictSame(testArgv({ get: () => [] } as unknown as LoadedConfig), [
    '--import=file://path/to/blah/import',
    '--import=file://path/to/has-import/import',
    '--enable-source-maps',
    '--import=file://path/to/@tapjs/processinfo/import',
  ])
})

t.test('registerHooks without register (no --loader)', async t => {
  const noRegister = {
    module: { register: undefined, registerHooks: () => {} },
  }
  t.test('all plugins have an import script', async t => {
    const { testArgv } = await t.mockImport<
      typeof import('../dist/esm/test-argv.js')
    >('../dist/esm/test-argv.js', { ...mocksAllImport, ...noRegister })
    t.strictSame(testArgv({ get: () => [] } as unknown as LoadedConfig), [
      '--import=file://path/to/blah/import',
      '--import=file://path/to/has-import/import',
      '--enable-source-maps',
      '--import=file://path/to/@tapjs/processinfo/import',
    ])
  })
  t.test('a loader-only plugin is an error', async t => {
    await t.rejects(
      t.mockImport('../dist/esm/test-argv.js', {
        ...mocks,
        ...noRegister,
      }),
      { message: /does not support --loader[^]*no-import\/loader/ },
    )
  })
})

t.test('no import support, only loader', async t => {
  const { testArgv } = await t.mockImport<
    typeof import('../dist/esm/test-argv.js')
  >('../dist/esm/test-argv.js', mocksNoImport)
  t.strictSame(testArgv({ get: () => [] } as unknown as LoadedConfig), [
    '--loader=file://path/to/blah/loader',
    '--loader=file://path/to/no-import/loader',
    '--no-warnings',
    '--enable-source-maps',
    '--loader=file://path/to/@tapjs/processinfo/loader',
  ])
})
