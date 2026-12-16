/**
 * some utilities for interfacing with npm in the `tap plugin` command
 */

import { LoadedConfig } from '@tapjs/config'
import { foregroundChild } from 'foreground-child'
import { mkdirp } from 'mkdirp'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const npmFreeEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k)),
)

let npmCwd: string | undefined = undefined
export const npmFindCwd = async (projectRoot: string): Promise<string> => {
  if (!npmCwd) {
    npmCwd = resolve(projectRoot, '.tap/plugins')
    await mkdirp(npmCwd + '/node_modules')
  }
  return npmCwd
}

// exported for testing
export const npmExe = process.platform === 'win32' ? 'npm.cmd' : 'npm'

/**
 * Node.js refuses to spawn a .cmd file without a shell (CVE-2024-27980),
 * so on Windows npm runs through cmd.exe as a single command line, with
 * each argument in double quotes. An argument list together with
 * `shell: true` would be joined without any quoting (DEP0190).
 * The program name stays unquoted, because npm.cmd cannot find its own
 * folder when it is called with quotes.
 */
const quoteWin32 = (arg: string) => {
  if (/["%\r\n]/.test(arg)) {
    throw new Error(`cannot pass ${JSON.stringify(arg)} to npm on Windows`)
  }
  return `"${arg}"`
}

// exported for testing
export const npmCommand = (
  args: string[],
): [command: string, args: string[], shell: boolean] =>
  process.platform === 'win32' ?
    [[npmExe, ...args.map(quoteWin32)].join(' '), [], true]
  : [npmExe, args, false]

/**
 * Run an npm command in the background, returning the result
 */
export const npmBg = (args: string[], npmCwd: string) => {
  const [command, commandArgs, shell] = npmCommand(args)
  return spawnSync(command, commandArgs, {
    env: {
      ...npmFreeEnv,
      npm_config_prefix: npmCwd,
    },
    encoding: 'utf8',
    cwd: npmCwd,
    shell,
  })
}

/**
 * Run an npm command in the foreground
 */
const npmFg = (
  args: string[],
  npmCwd: string,
  cb: (
    code: number | null,
    signal: NodeJS.Signals | null,
  ) =>
    | number
    | false
    | void
    | NodeJS.Signals
    | Promise<number | false | void | NodeJS.Signals | undefined>
    | undefined,
) => {
  const [command, commandArgs, shell] = npmCommand(args)
  return foregroundChild(
    command,
    commandArgs,
    {
      env: {
        ...npmFreeEnv,
        npm_config_prefix: npmCwd,
      },
      cwd: npmCwd,
      shell,
    },
    cb,
  )
}

// suppress all non-essential npm output
const quiet: string[] = [
  '--silent',
  '--no-audit',
  '--loglevel=error',
  '--no-progress',
  '--no-fund',
]

export const install = async (pkgs: string[], config: LoadedConfig) => {
  const npmCwd = await npmFindCwd(config.projectRoot)
  const args = ['install', ...quiet, '--save', ...pkgs]
  await new Promise<void>((res, rej) => {
    npmFg(args, npmCwd, (code, signal) => {
      // allow error exit to proceed
      if (code || signal) {
        rej(
          Object.assign(new Error('install failed'), {
            code,
            signal,
          }),
        )
        return
      }
      res()
      // do not exit
      return false
    })
  })
}

export const uninstall = async (pkgs: string[], config: LoadedConfig) => {
  const args = ['rm', ...quiet, ...pkgs]
  const npmCwd = await npmFindCwd(config.projectRoot)
  await new Promise<void>(res =>
    npmFg(args, npmCwd, (code, signal) => {
      // allow error exit to proceed
      res()
      return code || signal ? undefined : false
    }),
  )
}
