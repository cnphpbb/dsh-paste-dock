/**
 * Module hooks the client-half suites need to load src/*.ts straight from
 * Node's type stripping: the browser sources are written for a bundler and
 * import their siblings without an extension (`./shared`), and a DOM-free
 * process has no platform `react` seed word to hand i18n-react.ts.
 */
import { registerHooks } from 'node:module'
import { extname } from 'node:path'

export interface TsHooksOptions {
  /** File URL standing in for the platform `react` seed word. */
  react?: string
}

export function registerTsHooks(options: TsHooksOptions = {}): void {
  const stubs = new Map<string, string>()
  if (options.react !== undefined) {
    stubs.set('react', options.react)
    stubs.set('react/jsx-runtime', options.react)
  }
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const stub = stubs.get(specifier)
      if (stub !== undefined) return { url: stub, shortCircuit: true }
      try {
        return nextResolve(specifier, context)
      } catch (error) {
        // Type stripping does no extension guessing; retry the same specifier
        // the bundler resolves for the browser build.
        if (specifier.startsWith('.') && extname(specifier) === '') {
          return nextResolve(`${specifier}.ts`, context)
        }
        throw error
      }
    },
  })
}
