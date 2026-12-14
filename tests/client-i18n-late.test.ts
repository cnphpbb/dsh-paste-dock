// dsh-paste-dock — the locale plugin may load after us: the bounded retries.
// Run: npm test
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { registerTsHooks } from './lib/ts-hooks.ts'
import { FakeLocaleService } from './lib/fake-locale.ts'

registerTsHooks()

interface I18nApi {
  tr(key: string, params?: Record<string, unknown>): string
  installLocale(ctx: { get(name: string): unknown }): void
  getLocaleService(): FakeLocaleService | null
}

const i18n = (await import(new URL('../src/client/i18n.ts', import.meta.url).href)) as I18nApi

describe('installLocale — a service that arrives late', () => {
  test('is adopted by the first retry, not by the initial probe', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    let late: FakeLocaleService | null = null
    // The probe runs inside readService on every attempt, so flipping this
    // variable between ticks is exactly what a late-loading plugin looks like.
    const ctx = { get: (name: string) => (name === 'locale' ? late : undefined) }
    i18n.installLocale(ctx)
    assert.equal(i18n.getLocaleService(), null)
    t.mock.timers.tick(150)
    assert.equal(i18n.getLocaleService(), null, 'the 200 ms retry is not due yet')
    late = new FakeLocaleService()
    t.mock.timers.tick(100)
    assert.equal(i18n.getLocaleService(), late)
    assert.equal(i18n.tr('重试'), 'Retry')
  })

  test('the install is attempted once per bundle instance', () => {
    const replacement = new FakeLocaleService()
    const adopted = i18n.getLocaleService()
    i18n.installLocale({ get: () => replacement })
    assert.equal(i18n.getLocaleService(), adopted)
    assert.equal(replacement.registrations.length, 0)
  })
})
