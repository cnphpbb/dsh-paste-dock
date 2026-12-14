// dsh-paste-dock — i18n pure logic: dictionary registration, key fallback, placeholder fill.
// Run: npm test  (node:test, zero deps; the TypeScript source is imported directly)
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { I18N_NS, fill, identityOf, makeTr, registerDictionaries } from '../src/client/i18n-core.ts'
import { en } from '../src/client/locales/en.ts'
import { FakeLocaleService } from './lib/fake-locale.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

describe('fill — {name} placeholders', () => {
  test('substitutes every provided placeholder, including repeats', () => {
    assert.equal(fill('{p1} + {p1} = {p2}', { p1: '1', p2: '2' }), '1 + 1 = 2')
    assert.equal(fill('no slots here', { p1: 'unused' }), 'no slots here')
  })

  test('leaves an unprovided placeholder visible instead of dropping it', () => {
    assert.equal(fill('{p1} of {p2}', { p1: 'a' }), 'a of {p2}')
    assert.equal(fill('{missing}', {}), '{missing}')
  })

  test('stringifies non-string values and keeps an explicit empty one', () => {
    assert.equal(fill('{p1}', { p1: 0 }), '0')
    assert.equal(fill('{p1}', { p1: '' }), '')
    assert.equal(fill('{p1}', { p1: false }), 'false')
  })
})

describe('identityOf — the zh dictionary', () => {
  test('maps every key to itself so Chinese never falls back to English', () => {
    const dict = { 保存: 'Save', 打开: 'Open' }
    const identity = identityOf(dict)
    assert.deepEqual(identity, { 保存: '保存', 打开: '打开' })
    assert.equal(identity.保存, '保存')
  })

  test('does not mutate the source dictionary', () => {
    const dict = { 重试: 'Retry' }
    identityOf(dict)
    assert.deepEqual(dict, { 重试: 'Retry' })
    assert.equal(Object.keys(identityOf(dict)).length, 1)
  })
})

describe('registerDictionaries — namespace registration', () => {
  test('registers zh first (identity map) and then every supplied locale', () => {
    const service = new FakeLocaleService()
    registerDictionaries(service, { en, ja: { 重试: '再試行' } })
    assert.deepEqual(
      service.registrations.map((entry) => entry.locale),
      ['zh', 'en', 'ja'],
    )
    for (const entry of service.registrations) assert.equal(entry.ns, I18N_NS)
  })

  test('zh carries the identity map and en the real translation', () => {
    const service = new FakeLocaleService()
    registerDictionaries(service, { en })
    const zh = service.dictionaryFor('zh')
    const english = service.dictionaryFor('en')
    assert.ok(zh instanceof Map && english instanceof Map)
    assert.equal(zh?.get('重试'), '重试')
    assert.equal(english?.get('重试'), 'Retry')
    assert.equal(zh?.size, Object.keys(en).length)
  })
})

describe('makeTr — lookup plus placeholder fill', () => {
  test('translates a known key and falls back to the key itself', () => {
    const service = new FakeLocaleService()
    service.register(I18N_NS, 'en', {
      '已保存为 {p1}（{p2} 字符）': 'Saved as {p1} ({p2} characters)',
    })
    const tr = makeTr(service)
    assert.equal(
      tr('已保存为 {p1}（{p2} 字符）', { p1: 'pastes/a.txt', p2: 3 }),
      'Saved as pastes/a.txt (3 characters)',
    )
    assert.equal(tr('字典里没有这句'), '字典里没有这句')
  })

  test('without params the translated text is returned untouched', () => {
    const service = new FakeLocaleService()
    service.register(I18N_NS, 'en', { 未知错误: 'Unknown error' })
    const tr = makeTr(service)
    assert.equal(tr('未知错误'), 'Unknown error')
    assert.notEqual(tr('未知错误'), '未知错误')
  })
})

describe('src/client/locales/en.ts — the English dictionary', () => {
  const keys = Object.keys(en)
  const placeholders = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort()

  test('the Chinese source text is the key, and every value is a real translation', () => {
    assert.ok(keys.length > 0)
    assert.equal(new Set(keys).size, keys.length, 'keys must be unique')
    for (const key of keys) {
      assert.match(key, /[\u3400-\u9fff]/, `key is not Chinese source text: ${key}`)
      assert.ok((en[key] ?? '').trim().length > 0, `empty translation for: ${key}`)
      assert.notEqual(en[key], key, `untranslated entry: ${key}`)
    }
  })

  test('every {pN} placeholder of a key survives into its translation', () => {
    for (const key of keys) {
      assert.deepEqual(
        placeholders(en[key] ?? ''),
        placeholders(key),
        `placeholder drift for: ${key}`,
      )
    }
  })
})

describe('locale/*.json — the shipped locale set', () => {
  const LOCALES = ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'ru', 'zh'].map(
    (l) => `${l}.json`,
  )
  test('ships exactly the ten supported locales, each with a title and a description', () => {
    const dir = join(ROOT, 'locale')
    const files = readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .sort()
    assert.deepEqual(files, LOCALES)
    for (const file of files) {
      const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8')) as {
        meta?: { title?: unknown; description?: unknown }
      }
      assert.equal(typeof parsed.meta?.title, 'string', `${file} has no meta.title`)
      assert.ok(String(parsed.meta?.title).trim().length > 0, `${file} has an empty meta.title`)
      assert.ok(
        String(parsed.meta?.description).trim().length > 0,
        `${file} has an empty meta.description`,
      )
    }
  })
})
