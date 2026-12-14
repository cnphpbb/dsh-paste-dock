// dsh-paste-dock — the React locale subscription (platform react is stubbed).
// Run: npm test
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { registerTsHooks } from './lib/ts-hooks.ts'
import { FakeLocaleService } from './lib/fake-locale.ts'
import type { FakeReactCall } from './fixtures/fake-react.ts'

const FAKE_REACT = new URL('./fixtures/fake-react.ts', import.meta.url).href
registerTsHooks({ react: FAKE_REACT })

interface I18nApi {
  installLocale(ctx: { get(name: string): unknown }): void
  getLocaleService(): FakeLocaleService | null
  subscribeLocale(listener: () => void): () => void
}
interface FakeReactApi {
  lastCall: FakeReactCall | null
  resetFakeReact(): void
}
interface I18nReactApi {
  useLocaleRevision(): number
}

const fakeReact = (await import(FAKE_REACT)) as FakeReactApi
const i18n = (await import(new URL('../src/client/i18n.ts', import.meta.url).href)) as I18nApi
const i18nReact = (await import(
  new URL('../src/client/i18n-react.ts', import.meta.url).href
)) as I18nReactApi

let service: FakeLocaleService | null = null

describe('useLocaleRevision', () => {
  test('subscribes through the locale module and reports the live revision', () => {
    service = new FakeLocaleService()
    const adopted = service
    i18n.installLocale({ get: (name: string) => (name === 'locale' ? adopted : undefined) })
    assert.equal(i18n.getLocaleService(), adopted)
    fakeReact.resetFakeReact()

    const revision = i18nReact.useLocaleRevision()
    const call = fakeReact.lastCall
    assert.ok(call !== null, 'react.useSyncExternalStore must be called')
    assert.equal(
      call.subscribe,
      i18n.subscribeLocale,
      'the module subscription is passed down by identity',
    )
    assert.equal(call.getSnapshot(), adopted.getSnapshot().revision)
    assert.equal(call.getServerSnapshot?.(), 0, 'no locale service during SSR')
    assert.equal(revision, adopted.getSnapshot().revision)
  })

  test('a locale switch bumps the revision the hook re-renders on', () => {
    assert.ok(service !== null)
    const before = service.getSnapshot().revision
    service.setActive('ja')
    const after = i18nReact.useLocaleRevision()
    assert.ok(service.getSnapshot().revision > before)
    assert.equal(after, service.getSnapshot().revision)
    assert.equal(service.getSnapshot().active, 'ja')
  })
})
