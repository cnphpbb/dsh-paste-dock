// dsh-paste-dock — better-sidebar 服务替换时的活引用语义（运行期断言）。
// Run: npm test
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { registerTsHooks } from './lib/ts-hooks.ts'

const FAKE_REACT = new URL('./fixtures/fake-react.ts', import.meta.url).href
registerTsHooks({ react: FAKE_REACT })

interface HintApi {
  adoptBetterSidebar(service: unknown): void
}
interface SharedApi {
  shared: { betterSidebarService: unknown; betterSidebarEverAdopted: boolean }
}

const hint = (await import(new URL('../src/client/hint.ts', import.meta.url).href)) as HintApi
const { shared } = (await import(
  new URL('../src/client/shared.ts', import.meta.url).href
)) as SharedApi

describe('betterSidebar service replacement — live reference', () => {
  test('adopt replaces the live service, null clears it, and the ever-adopted latch stays set', () => {
    const svc1 = { registerTab() {}, openTab() {} }
    const svc2 = { registerTab() {}, openTab() {} }
    const originalLog = console.log
    console.log = () => {}
    try {
      shared.betterSidebarEverAdopted = false
      shared.betterSidebarService = null

      hint.adoptBetterSidebar(svc1)
      assert.equal(shared.betterSidebarService, svc1, 'arrival stores the live service')
      assert.equal(shared.betterSidebarEverAdopted, true, 'real service latches')

      hint.adoptBetterSidebar(svc2)
      assert.equal(shared.betterSidebarService, svc2, 'reload replaces the live reference')

      hint.adoptBetterSidebar(null)
      assert.equal(shared.betterSidebarService, null, 'withdrawal clears the live reference')
      assert.equal(
        shared.betterSidebarEverAdopted,
        true,
        'latch is never cleared (hint stays quiet)',
      )

      hint.adoptBetterSidebar(svc2)
      assert.equal(shared.betterSidebarService, svc2, 're-arrival after withdrawal rebinds')
    } finally {
      console.log = originalLog
    }
  })
})
