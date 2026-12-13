// the arguments when running test files, abstracted from run.ts for testing
import type { LoadedConfig } from '@tapjs/config'
import {
  execArgv,
  importLoaders,
  loaderFallbacks,
  loaders,
} from '@tapjs/test'
import module from 'node:module'
import { resolveImportSync } from 'resolve-import/resolve-import-sync'
import { argvToNodeOptions, nodeOptionsToArgv } from 'node-options-to-argv'

// if we have Module.register() or Module.registerHooks(), then use
// --import wherever possible. Newer node versions have no register()
// (or --loader), so it can't be the only thing we check.
const { register, registerHooks } = module as {
  register?: (...a: any) => any
  registerHooks?: (...a: any) => any
}
const useImport = !!(register || registerHooks)
// no register() means no --loader either
const noLoaderFlag = !register && !!registerHooks

const testModule = String(
  resolveImportSync('@tapjs/test', import.meta.url),
)

const resolveLoaders = (loaders: string[]) =>
  Promise.all(
    loaders.map(async loader =>
      String(resolveImportSync(loader, testModule)),
    ),
  )
const importScripts = await resolveLoaders(useImport ? importLoaders : [])
const loaderScripts = await resolveLoaders(
  useImport ? loaders : loaderFallbacks,
)
if (noLoaderFlag && loaderScripts.length) {
  throw new Error(
    `This version of node does not support --loader, but these ` +
      `plugins only provide a loader, with no import script:\n` +
      loaders.map(l => `  ${l}`).join('\n'),
  )
}

const pi =
  useImport ?
    `--import=${resolveImportSync(
      '@tapjs/processinfo/import',
      import.meta.url,
    )}`
  : `--loader=${resolveImportSync(
      '@tapjs/processinfo/loader',
      import.meta.url,
    )}`

const always = [
  ...importScripts.map(l => `--import=${l}`),
  ...loaderScripts.map(l => `--loader=${l}`),
  ...(useImport && !loaderScripts.length ? [] : ['--no-warnings']),
  '--enable-source-maps',
  // ensure this always comes last in the list
  pi,
]

// used by the `tap node-options` command
// include the current NODE_OPTIONS and execArgv, and remove any
// duplicates.
export const nodeOptions = (config: LoadedConfig) =>
  argvToNodeOptions([
    ...new Set([
      ...process.execArgv,
      ...nodeOptionsToArgv(process.env.NODE_OPTIONS ?? ''),
      ...always,
      ...execArgv(config.values),
    ]),
  ])

export const testArgv = (config: LoadedConfig) => [
  ...always,
  ...execArgv(config.values),
  ...(config.get('node-arg') || []),
]
