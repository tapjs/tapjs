// Synchronous ts-node ESM hooks, for node versions that have no
// module.register(). It and --loader are being removed from node
// (nodejs/node#67090; already gone in nightlies such as
// v28.0.0-nightly20261212a8b5a64b24).
//
// This is a port of createEsmHooks() from the (frozen, unmaintained)
// @isaacs/ts-node-temp-fork-for-pr-2009 package, using that package as-is.
// The fork's hooks are only async because the old loader API required it;
// everything they call (resolve, getFormat, compile) is synchronous.
//
// This is a stopgap, and should be deleted along with the rest of the
// ts-node integration when @tapjs/typescript stops using ts-node.
import { createRequire, registerHooks } from 'node:module'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath, format, pathToFileURL } from 'node:url'

// This whole file is exercised by test/sync-hooks.ts, which runs it in a
// child process, so it does not show up in this process's coverage.
/* c8 ignore start */
const FORK = '@isaacs/ts-node-temp-fork-for-pr-2009'
const require = createRequire(import.meta.url)
// the fork's exports map does not expose its internals, so load by path
const forkDist = dirname(require.resolve(FORK))

const normalizeSlashes = (s: string) => s.replace(/\\/g, '/')

// a node-style specifier has no protocol; otherwise we only handle file:
const protocolOf = (s: string) =>
  /^([a-z][a-z\d+.-]*:)/i.exec(s)?.[1]?.toLowerCase() ?? null
const isFileOrNodeStyle = (s: string) => {
  const p = protocolOf(s)
  return p === null || p === 'file:'
}
// file://host/path (anything but file:///path) is not ours to resolve
const hasHostname = (s: string) =>
  s.startsWith('file://') && !s.startsWith('file:///')

type Hook = (...args: any[]) => any

export const registerSyncHooks = () => {
  const service = require(FORK).register()
  const resolveImpl = service.getNodeEsmResolver()
  const formatImpl = service.getNodeEsmGetFormat()
  const { extensions, moduleTypeClassifier } = service

  const runMainHackUrl = String(
    pathToFileURL(resolve(forkDist, '../dist-raw/runmain-hack.js')),
  )
  // node does not say which resolve() call is for the entrypoint
  const isProbablyEntrypoint = (specifier: string, parentURL?: string) =>
    (parentURL === undefined || parentURL === runMainHackUrl) &&
    specifier.startsWith('file://')
  const entrypoints = new Set<string>()

  const resolveHook: Hook = (specifier, context, nextResolve) => {
    // registerHooks() also sees require(), which ts-node's own require
    // hook already handles.
    const { conditions = [] } = context
    if (conditions.includes('require') && !conditions.includes('import')) {
      return nextResolve(specifier, context)
    }
    const defer = () => nextResolve(specifier, context)
    const withFallback = (cb: () => any) => {
      try {
        const r = cb()
        if (r?.url && isProbablyEntrypoint(specifier, context.parentURL)) {
          entrypoints.add(r.url)
        }
        return r
      } catch (esmError) {
        if (!isProbablyEntrypoint(specifier, context.parentURL)) {
          throw esmError
        }
        // https://github.com/nodejs/node/discussions/41711
        try {
          const url = String(
            pathToFileURL(
              createRequire(process.cwd()).resolve(
                fileURLToPath(specifier),
              ),
            ),
          )
          entrypoints.add(url)
          return { url, format: 'commonjs' }
        } catch {
          throw esmError
        }
      }
    }
    const ours = isFileOrNodeStyle(specifier) && !hasHostname(specifier)
    return {
      ...withFallback(
        ours ?
          () =>
            resolveImpl.defaultResolve(
              specifier,
              context,
              (s: string, c: any) => nextResolve(s, c),
            )
        : defer,
      ),
      shortCircuit: true,
    }
  }

  const getFormat = (url: string, context: any) => {
    const defaultGetFormat = formatImpl.defaultGetFormat
    const defer = (u = url) =>
      defaultGetFormat(u, context, defaultGetFormat)
    const withFallback = (cb: () => any) => {
      try {
        return cb()
      } catch (e) {
        if (!entrypoints.has(url)) throw e
        return { format: 'commonjs' }
      }
    }
    if (!isFileOrNodeStyle(url)) return withFallback(defer)

    const path = fileURLToPath(url)
    const ext = extname(path)
    const ignored = service.ignored(path)
    const equivalent = extensions.nodeEquivalents.get(ext)
    // ask node how it would treat the emitted extension (.mts -> .mjs)
    const nodeSays =
      equivalent && !ignored ?
        withFallback(() => defer(format(pathToFileURL(path + equivalent))))
      : withFallback(defer)

    if (
      !ignored &&
      (nodeSays.format === 'commonjs' || nodeSays.format === 'module')
    ) {
      const { moduleType } =
        moduleTypeClassifier.classifyModuleByModuleTypeOverrides(
          normalizeSlashes(path),
        )
      if (moduleType === 'cjs') return { format: 'commonjs' }
      if (moduleType === 'esm') return { format: 'module' }
    }
    return nodeSays
  }

  const loadHook: Hook = (url, context, nextLoad) => {
    // same as resolve: require() is handled by ts-node's require hook,
    // and the async hooks this is ported from never saw it
    const { conditions = [] } = context
    if (conditions.includes('require') && !conditions.includes('import')) {
      return nextLoad(url, context)
    }
    const fmt = context.format ?? getFormat(url, context).format
    // node's loader plus ts-node's require hook compile commonjs
    if (fmt === 'builtin' || fmt === 'commonjs') {
      return nextLoad(url, { ...context, format: fmt })
    }
    const { source } = nextLoad(url, { ...context, format: fmt })
    if (source === undefined || source === null) {
      throw new Error(
        `Failed to load source for '${url}' (format '${fmt}')`,
      )
    }
    if (!isFileOrNodeStyle(url)) return { format: fmt, source }
    const path = fileURLToPath(url)
    let compiled = String(source)
    if (!service.ignored(path)) {
      try {
        compiled = service.compile(compiled, path)
      } catch (er) {
        // same as the original hooks: a plain Error, without ts-node's
        // own stack frames, but with the diagnostic codes
        const tsErr = er as Error & { diagnosticCodes?: number[] }
        const err = new Error(tsErr.message.trimEnd())
        Object.assign(err, { diagnosticCodes: tsErr.diagnosticCodes })
        Error.captureStackTrace(err, loadHook)
        throw err
      }
    }
    return { format: fmt, source: compiled, shortCircuit: true }
  }

  registerHooks({ resolve: resolveHook, load: loadHook })
}
/* c8 ignore stop */
