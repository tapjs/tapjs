// Run tests the way they run on a node that has no module.register():
// delete it in a preload, then load the plugin's import script.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import t from 'tap'

const importScript = pathToFileURL(
  resolve(import.meta.dirname, '../dist/esm/import.mjs'),
).href

const dir = t.testdir({
  'no-register.cjs': `delete require('node:module').register`,
  'package.json': JSON.stringify({ type: 'module' }),
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'es2022',
      module: 'nodenext',
      moduleResolution: 'nodenext',
      strict: true,
      skipLibCheck: true,
      rootDir: '.',
    },
  }),
  // enums need a real transform, not just type stripping
  'enum.ts': `enum Color { Red, Green }
console.log('enum', Color.Green)`,
  // .js specifier that is really a .ts file
  'dotjs.ts': `import { dep } from './dep.js'
console.log('dotjs', dep)`,
  'dep.ts': `export const dep: string = 'from dep.ts'`,
  'esm-from-cts.ts': `import './c.cjs'`,
  'c.cts': `declare const require: any
enum E { A = 'c' }
console.log('cts', E.A, typeof require)`,
  'type-error.ts': `const n: number = 'not a number'
console.log(n)`,
  cjs: {
    'package.json': JSON.stringify({ type: 'commonjs' }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        module: 'commonjs',
        target: 'es2022',
        strict: true,
      },
    }),
    // extensionless import, as a commonjs package does
    'a.ts': `import { b } from './b'
console.log('cjs', b)`,
    'b.ts': `export const b: string = 'from b'`,
  },
})

const run = (file: string, env: Record<string, string> = {}, cwd = dir) =>
  spawnSync(
    process.execPath,
    [
      '--require',
      resolve(dir, 'no-register.cjs'),
      '--import',
      importScript,
      file,
    ],
    {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, TS_NODE_TRANSPILE_ONLY: '1', ...env },
    },
  )

t.test('without module.register()', async t => {
  t.test('enum', async t => {
    const r = run('enum.ts')
    t.equal(r.status, 0, r.stderr)
    t.match(r.stdout, 'enum 1')
  })
  t.test('.js specifier resolves to .ts', async t => {
    const r = run('dotjs.ts')
    t.equal(r.status, 0, r.stderr)
    t.match(r.stdout, 'dotjs from dep.ts')
  })
  t.test('.cts, imported from esm', async t => {
    const r = run('esm-from-cts.ts')
    t.equal(r.status, 0, r.stderr)
    t.match(r.stdout, 'cts c function')
  })
  t.test('commonjs package, extensionless import', async t => {
    const r = run('a.ts', {}, resolve(dir, 'cjs'))
    t.equal(r.status, 0, r.stderr)
    t.match(r.stdout, 'cjs from b')
  })
  t.test('type errors are caught when typechecking', async t => {
    const r = run('type-error.ts', { TS_NODE_TRANSPILE_ONLY: '0' })
    t.not(r.status, 0)
    t.match(r.stderr, /TS2322/)
  })
})
