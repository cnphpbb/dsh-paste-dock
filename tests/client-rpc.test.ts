// dsh-paste-dock — the pasteStore wire layer: envelope, timeout, config adoption.
// Run: npm test
import { test, describe, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { registerTsHooks } from './lib/ts-hooks.ts'

registerTsHooks()

interface WireCall {
  api: string
  endpoint: string
  payload: unknown
  abortedAtCall: boolean
  signal: AbortSignal
}
type Wire = (
  api: string,
  endpoint: string,
  payload: unknown,
  signal: AbortSignal,
) => Promise<unknown>

interface RpcModule {
  callPasteStore<T = Record<string, unknown>>(
    connection: unknown,
    endpoint: string,
    args: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<T>
  savePaste(
    connection: unknown,
    sessionId: string,
    text: string,
  ): Promise<{ path: string; chars: number }>
  fetchHostConfig(connection: unknown, signal?: AbortSignal): Promise<Record<string, unknown>>
  applyRemoteConfig(remote: Record<string, unknown>, origin: string): boolean
}

interface SharedState {
  minChars: number
  maxBytes: number
  chipBadge: boolean
  dockEnabled: boolean
  alwaysRaw: boolean
  configCache: Record<string, unknown> | null
}

interface SharedModule {
  shared: SharedState
  DEFAULT_MIN_CHARS: number
  DEFAULT_MAX_BYTES: number
  DEFAULT_CHIP_BADGE: boolean
  DEFAULT_DOCK: boolean
}

const rpc = (await import(new URL('../src/client/rpc.ts', import.meta.url).href)) as RpcModule
const sharedModule = (await import(
  new URL('../src/client/shared.ts', import.meta.url).href
)) as SharedModule

/** Console traffic is captured: the config path logs what it adopted (or refused). */
const logs: string[] = []
const warnings: string[] = []
console.log = (...args: unknown[]) => {
  logs.push(args.map((arg) => String(arg)).join(' '))
}
console.warn = (...args: unknown[]) => {
  warnings.push(args.map((arg) => String(arg)).join(' '))
}

function connectionOf(call: Wire): { rpc: { call: Wire } } {
  return { rpc: { call } }
}

/**
 * A carrier whose rpc.call records the wire arguments and answers with result.
 */
function recorder(result: unknown): { calls: WireCall[]; connection: { rpc: { call: Wire } } } {
  const calls: WireCall[] = []
  const connection = connectionOf(async (api, endpoint, payload, signal) => {
    calls.push({ api, endpoint, payload, abortedAtCall: signal.aborted, signal })
    return result
  })
  return { calls, connection }
}

/** A carrier that only settles when the call is aborted. */
function abortableCall(): Wire {
  return (_api, endpoint, _payload, signal) =>
    new Promise((_resolve, reject) => {
      const fail = (): void => reject(new Error(`${endpoint} aborted`))
      if (signal.aborted) fail()
      else signal.addEventListener('abort', fail, { once: true })
    })
}

beforeEach(() => {
  sharedModule.shared.minChars = sharedModule.DEFAULT_MIN_CHARS
  sharedModule.shared.maxBytes = sharedModule.DEFAULT_MAX_BYTES
  sharedModule.shared.chipBadge = sharedModule.DEFAULT_CHIP_BADGE
  sharedModule.shared.dockEnabled = sharedModule.DEFAULT_DOCK
  sharedModule.shared.alwaysRaw = false
  sharedModule.shared.configCache = null
  logs.length = 0
  warnings.length = 0
})

describe('callPasteStore — one wire call', () => {
  test('returns the gateway value and passes the args envelope', async () => {
    const { calls, connection } = recorder({ ok: true, value: { path: 'pastes/a.txt', chars: 3 } })
    const value = await rpc.callPasteStore(
      connection,
      'pasteStore/getConfig',
      { minChars: 500 },
      1000,
    )
    assert.deepEqual(value, { path: 'pastes/a.txt', chars: 3 })
    assert.equal(calls.length, 1)
    assert.equal(calls[0]?.api, '/api')
    assert.equal(calls[0]?.endpoint, 'pasteStore/getConfig')
    assert.deepEqual(calls[0]?.payload, { args: { minChars: 500 } })
    assert.equal(calls[0]?.abortedAtCall, false)
  })

  test('unwraps the gateway error envelope into the message', async () => {
    const { connection } = recorder({ ok: false, error: { code: 'E_PERM', message: 'denied' } })
    await assert.rejects(
      rpc.callPasteStore(connection, 'pasteStore/savePaste', {}, 1000),
      /pasteStore\/savePaste failed: E_PERM: denied/,
    )
    await assert.rejects(
      rpc.callPasteStore(connection, 'pasteStore/savePaste', {}, 1000),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.ok(error.message.includes('denied'))
        return true
      },
    )
  })

  test('an envelope with no detail, or with a falsy value, counts as a failure', async () => {
    const empty = recorder({ ok: false })
    await assert.rejects(
      rpc.callPasteStore(empty.connection, 'pasteStore/getConfig', {}, 1000),
      /failed: unknown error/,
    )
    const nullValue = recorder({ ok: true, value: null })
    await assert.rejects(
      rpc.callPasteStore(nullValue.connection, 'pasteStore/getConfig', {}, 1000),
      /failed: unknown error/,
    )
  })

  test('a call that outlives the timeout is aborted instead of hanging the paste', async () => {
    const started = Date.now()
    await assert.rejects(
      rpc.callPasteStore(connectionOf(abortableCall()), 'pasteStore/savePaste', {}, 10),
      /pasteStore\/savePaste aborted/,
    )
    assert.ok(Date.now() - started < 1000, 'the timeout must fire, not wait on the carrier')
  })

  test('an outer abort (unmount) wins over a long timeout', async () => {
    const controller = new AbortController()
    const observed: AbortSignal[] = []
    const connection = connectionOf((api, endpoint, payload, signal) => {
      observed.push(signal)
      return abortableCall()(api, endpoint, payload, signal)
    })
    const pending = rpc.callPasteStore(
      connection,
      'pasteStore/savePaste',
      {},
      5000,
      controller.signal,
    )
    setTimeout(() => controller.abort(), 5)
    const started = Date.now()
    await assert.rejects(pending, /aborted/)
    assert.ok(Date.now() - started < 1000, 'cancellation must not wait out the 5s timeout')
    assert.equal(observed[0]?.aborted, true, 'the caller abort is relayed to the carrier signal')
  })

  test('a signal aborted before the call reaches the carrier aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const { calls, connection } = recorder({ ok: true, value: { path: 'pastes/b.txt', chars: 1 } })
    const value = await rpc.callPasteStore(
      connection,
      'pasteStore/getConfig',
      {},
      5000,
      controller.signal,
    )
    assert.equal(calls[0]?.abortedAtCall, true)
    assert.deepEqual(value, { path: 'pastes/b.txt', chars: 1 })
  })
})

describe('savePaste / fetchHostConfig — the endpoint literals', () => {
  test('savePaste sends text and session id to pasteStore/savePaste', async () => {
    const { calls, connection } = recorder({ ok: true, value: { path: 'pastes/x.txt', chars: 11 } })
    const saved = await rpc.savePaste(connection, 's-42', 'hello world')
    assert.deepEqual(saved, { path: 'pastes/x.txt', chars: 11 })
    assert.equal(calls[0]?.endpoint, 'pasteStore/savePaste')
    assert.deepEqual(calls[0]?.payload, { args: { text: 'hello world', sessionId: 's-42' } })
  })

  test('fetchHostConfig sends an empty args envelope and forwards the abort signal', async () => {
    const { calls, connection } = recorder({ ok: true, value: { minChars: 500 } })
    const controller = new AbortController()
    const config = await rpc.fetchHostConfig(connection, controller.signal)
    assert.deepEqual(config, { minChars: 500 })
    assert.equal(calls[0]?.endpoint, 'pasteStore/getConfig')
    assert.deepEqual(calls[0]?.payload, { args: {} })
    assert.ok(
      calls[0]?.signal instanceof AbortSignal,
      'the wire call always carries a boundable signal',
    )
    assert.equal(calls[0]?.abortedAtCall, false)
  })
})

describe('applyRemoteConfig — the host is the authority', () => {
  const good = { minChars: 42, maxBytes: 2048, chipBadge: false, dock: false, alwaysRaw: true }

  test('adopts a confirmed payload, caches it and reports it usable', () => {
    const payload = { ...good }
    assert.equal(rpc.applyRemoteConfig(payload, 'host'), true)
    assert.equal(sharedModule.shared.minChars, 42)
    assert.equal(sharedModule.shared.maxBytes, 2048)
    assert.equal(sharedModule.shared.chipBadge, false)
    assert.equal(sharedModule.shared.dockEnabled, false)
    assert.equal(sharedModule.shared.alwaysRaw, true)
    assert.equal(sharedModule.shared.configCache, payload)
    assert.match(logs[0] ?? '', /minChars=42/)
  })

  test('refuses a bad threshold, keeps the previous one and caches nothing', () => {
    const payload = { minChars: 0, chipBadge: true, dock: true }
    assert.equal(rpc.applyRemoteConfig(payload, 'settings row'), false)
    assert.equal(sharedModule.shared.minChars, sharedModule.DEFAULT_MIN_CHARS)
    assert.equal(sharedModule.shared.configCache, null)
    assert.match(warnings[0] ?? '', /settings row sent an unusable minChars/)
  })

  test('the display switches fail independently of the threshold', () => {
    assert.equal(rpc.applyRemoteConfig({ minChars: 0, chipBadge: true, dock: true }, 'host'), false)
    assert.equal(sharedModule.shared.chipBadge, true)
    assert.equal(sharedModule.shared.dockEnabled, true)
    assert.equal(sharedModule.shared.alwaysRaw, false, 'an absent boolean keeps the previous value')
  })

  test('every non-integer or non-positive threshold is refused', () => {
    for (const minChars of [0, -5, 1.5, '500', null]) {
      assert.equal(
        rpc.applyRemoteConfig({ minChars }, 'host'),
        false,
        `accepted minChars=${String(minChars)}`,
      )
      assert.equal(sharedModule.shared.minChars, sharedModule.DEFAULT_MIN_CHARS)
      assert.equal(sharedModule.shared.configCache, null)
    }
    assert.equal(warnings.filter((line) => /unusable minChars/.test(line)).length, 5)
  })

  test('the byte ceiling fails independently of the threshold', () => {
    const payload = { minChars: 12, maxBytes: 64 * 1024 * 1024 + 1 }
    assert.equal(
      rpc.applyRemoteConfig(payload, 'host'),
      true,
      'the threshold alone makes the payload usable',
    )
    assert.equal(sharedModule.shared.minChars, 12)
    assert.equal(sharedModule.shared.maxBytes, sharedModule.DEFAULT_MAX_BYTES)
    assert.equal(sharedModule.shared.configCache, payload)
    assert.match(warnings[0] ?? '', /unusable maxBytes/)
  })

  test('a legal byte ceiling is adopted even when the threshold was refused', () => {
    assert.equal(rpc.applyRemoteConfig({ minChars: 0, maxBytes: 4096 }, 'host'), false)
    assert.equal(sharedModule.shared.maxBytes, 4096)
    assert.equal(sharedModule.shared.minChars, sharedModule.DEFAULT_MIN_CHARS)
  })

  test('the documented 64 MiB boundary is the last accepted ceiling', () => {
    const cap = 64 * 1024 * 1024
    assert.equal(rpc.applyRemoteConfig({ minChars: 10, maxBytes: cap }, 'host'), true)
    assert.equal(sharedModule.shared.maxBytes, cap)
    assert.equal(rpc.applyRemoteConfig({ minChars: 10, maxBytes: cap + 1 }, 'host'), true)
    assert.equal(sharedModule.shared.maxBytes, cap)
  })
})
