// Run tests the way they run on a node that has no module.register():
// delete it in a preload, then load the plugin's import script.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import t from 'tap'

// each case spawns node and compiles TypeScript, and the type-checking
// ones take ~10s on a busy machine; the default 30s is too tight
t.setTimeout(120_000)

const importScript = new URL('../dist/esm/import.mjs', import.meta.url)
  .href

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
  // a package with no "type" field, the usual layout for commonjs
  notype: {
    'package.json': '{}',
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        module: 'commonjs',
        target: 'es2022',
        strict: true,
      },
    }),
    // require() of a file with an extension node does not know
    'req-unknown-ext.js': `console.log('lib', require('./bin/lib.foo'))`,
    bin: { 'lib.foo': `module.exports = 'unknown ext'` },
    // require() of a .ts file
    'req-ts.js': `console.log('ts', require('./b.ts').b)`,
    'b.ts': `export const b: string = 'from b.ts'`,
    // require() of esm syntax in a .js file
    'req-esm.js': `console.log('esm', require('./esm.js').x)`,
    'esm.js': `export const x = 'esm syntax'`,
  },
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
      env: {
        ...process.env,
        // CI sets FORCE_COLOR, which would colorize the numbers that
        // console.log prints and break the string matches below
        FORCE_COLOR: '0',
        TS_NODE_TRANSPILE_ONLY: '1',
        ...env,
      },
    },
  )

// registerHooks() was too buggy for this before node 24.13.1, and a node
// that old still has register(), so tap never takes this path there
const [major = 0, minor = 0, patch = 0] = process.versions.node
  .split('.')
  .map(Number)
const hooksOk =
  major > 24 ||
  (major === 24 && (minor > 13 || (minor === 13 && patch >= 1)))

t.test(
  'without module.register()',
  {
    skip: !hooksOk && 'registerHooks() is not reliable on this node',
  },
  async t => {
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
    // require() calls are left to ts-node's own require hook
    const notype = resolve(dir, 'notype')
    t.test('require() of an unknown extension', async t => {
      const r = run('req-unknown-ext.js', {}, notype)
      t.equal(r.status, 0, r.stderr)
      t.match(r.stdout, 'lib unknown ext')
    })
    t.test(
      'require() of .ts, compiled once, even when typechecking',
      async t => {
        for (const TS_NODE_TRANSPILE_ONLY of ['1', '0']) {
          const r = run('req-ts.js', { TS_NODE_TRANSPILE_ONLY }, notype)
          t.equal(r.status, 0, r.stderr)
          t.match(r.stdout, 'ts from b.ts')
        }
      },
    )
    t.test(
      'require() of esm syntax in a .js file',
      {
        skip:
          parseInt(process.versions.node, 10) < 24 && 'needs require(esm)',
      },
      async t => {
        const r = run('req-esm.js', {}, notype)
        t.equal(r.status, 0, r.stderr)
        t.match(r.stdout, 'esm esm syntax')
      },
    )
    t.test('type errors are caught when typechecking', async t => {
      const r = run('type-error.ts', { TS_NODE_TRANSPILE_ONLY: '0' })
      t.not(r.status, 0)
      t.match(r.stderr, /TS2322/)
      t.match(r.stderr, 'Unable to compile TypeScript')
    })
  },
)
