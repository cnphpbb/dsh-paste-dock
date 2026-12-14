// dsh-paste-dock — the UI-localization entry: adoption, fallback and subscription.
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
  subscribeLocale(listener: () => void): () => void
  onLocaleChange(listener: () => void): void
}

const i18n = (await import(new URL('../src/client/i18n.ts', import.meta.url).href)) as I18nApi

/** What the two early subscribers saw, in delivery order. */
const fired: string[] = []
let off: (() => void) | null = null
let service: FakeLocaleService | null = null

describe('tr — before a locale service arrives', () => {
  test('returns the Chinese key and still fills params', () => {
    assert.equal(i18n.tr('重试'), '重试')
    assert.equal(
      i18n.tr('已保存为 {p1}（{p2} 字符）', { p1: 'pastes/x.txt', p2: 9 }),
      '已保存为 pastes/x.txt（9 字符）',
    )
    assert.equal(i18n.getLocaleService(), null)
  })
})

describe('subscriptions — queued until the service shows up', () => {
  test('subscribeLocale returns a disposer and fires nothing while the service is absent', () => {
    const disposer = i18n.subscribeLocale(() => fired.push('sub'))
    i18n.onLocaleChange(() => fired.push('change'))
    assert.equal(typeof disposer, 'function')
    assert.deepEqual(fired, [])
    off = disposer
  })

  test('installLocale registers the dictionaries, adopts the service and wakes the queue', () => {
    assert.equal(service, null)
    service = new FakeLocaleService()
    const ctx = { get: (name: string) => (name === 'locale' ? service : undefined) }
    i18n.installLocale(ctx)
    assert.equal(i18n.getLocaleService(), service)
    assert.deepEqual(
      service.registrations.map((entry) => entry.locale),
      ['zh', 'en'],
    )
    assert.equal(i18n.tr('重试'), 'Retry')
    assert.deepEqual(fired, ['sub', 'change'])
  })

  test('a live locale switch re-translates through the same binding', () => {
    assert.ok(service !== null)
    service.setActive('zh')
    assert.equal(i18n.tr('重试'), '重试')
    service.setActive('en')
    assert.equal(i18n.tr('重试'), 'Retry')
    assert.deepEqual(fired, ['sub', 'change', 'sub', 'change', 'sub', 'change'])
  })
})

describe('tr — after adoption', () => {
  test('fills placeholders from the registered dictionary', () => {
    assert.equal(
      i18n.tr('已自定义；部署默认值 {p1} 字符（cordis.patch.yml）', { p1: 500 }),
      'Customized; deployment default 500 characters (cordis.patch.yml)',
    )
    assert.equal(i18n.tr('已保存，立即生效'), 'Saved, effective immediately')
  })

  test('an unknown key stays visible as the Chinese source text', () => {
    assert.equal(i18n.tr('这句没有翻译'), '这句没有翻译')
    off?.()
    assert.equal(typeof off, 'function')
  })
})
