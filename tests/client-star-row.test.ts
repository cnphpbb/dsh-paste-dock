// dsh-paste-dock — the panel star-row copy: one DOM row, S-variant footer.
// Run: npm test
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { mountStarRow } from '../src/client/star-row-copy.ts'
import { FakeDocument, FakeElement, FakeStorage } from './lib/fake-dom.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }

const REPO_URL = 'https://github.com/drscrewdriver/dsh-paste-dock'
const SUPPORT_KEY = 'dsh.star.paste-dock.v4.supported'
const RETIRED_KEYS = [
  'dsh.star.paste-dock.v3.supported',
  'dsh.star.paste-dock.v2.dismissed',
  'dsh.star.paste-dock.dismissed',
]

interface Harness {
  doc: FakeDocument
  storage: FakeStorage
  row: FakeElement
}

/** Mount the row on a fresh document/localStorage pair (the globals the source reads). */
function mount(lang = 'en', configure?: (storage: FakeStorage) => void): Harness {
  const doc = new FakeDocument()
  doc.documentElement.lang = lang
  const storage = new FakeStorage()
  configure?.(storage)
  Object.assign(globalThis, { document: doc, localStorage: storage })
  const row = mountStarRow(doc as unknown as Document) as unknown as FakeElement
  return { doc, storage, row }
}

describe('mountStarRow — the S-variant footer', () => {
  test('injects each style sheet exactly once', () => {
    const first = mount()
    assert.equal(first.doc.getElementById('dsh-star-row-style') !== null, true)
    assert.equal(first.doc.getElementById('dsh-star-foot-style') !== null, true)
    const styles = (): number =>
      first.doc.created.filter((element) => element.tagName === 'style').length
    assert.equal(styles(), 2, 'row style plus footer style on the first mount')
    mountStarRow(first.doc as unknown as Document)
    assert.equal(first.doc.created.filter((e) => e.id === 'dsh-star-row-style').length, 1)
    assert.equal(first.doc.created.filter((e) => e.id === 'dsh-star-foot-style').length, 1)
  })

  test('returns the two-line footer with the baked version', () => {
    const { row } = mount()
    assert.equal(row.className, 'dsh-star-foot')
    assert.equal(row.children.length, 2, 'one line for the ask and star, one for the issue')
    assert.equal(row.byClass('dsh-star-ver')?.textContent, 'v' + PKG.version)
  })

  test('draws the star and issue actions as links with safe targets', () => {
    const { row } = mount()
    const star = row.descendants().find((element) => element.textContent === '⭐ Star on GitHub')
    assert.ok(star, 'the star pill must exist')
    assert.equal(star?.tagName, 'a')
    assert.equal(star?.href, REPO_URL)
    assert.equal(star?.target, '_blank')
    assert.equal(star?.rel, 'noopener noreferrer')
    const issue = row
      .descendants()
      .find((element) => element.textContent === '💬 Feedback / open an issue')
    assert.equal(issue?.href, REPO_URL + '/issues/new')
    assert.equal(row.byClass('dsh-star-ask')?.textContent, 'Finding it useful?')
  })
})

describe('mountStarRow — confirmed support', () => {
  test('the support button collapses the footer and remembers the v4 key', () => {
    const { storage, row } = mount()
    const container = new FakeElement('div')
    container.appendChild(row)
    const support = row.byClass('dsh-star-support')
    assert.ok(support, 'the support button must exist')
    assert.equal(support?.tagName, 'button')
    assert.equal(support?.type, 'button')

    support?.dispatch('click')

    assert.equal(storage.getItem(SUPPORT_KEY), '1')
    const collapsed = container.children[0]
    assert.equal(collapsed?.className, 'dsh-star-foot-collapsed')
    assert.equal(
      collapsed?.byClass('dsh-star-support'),
      undefined,
      'the buttons are gone after confirming',
    )
    assert.equal(collapsed?.byClass('dsh-star-row')?.href, REPO_URL)
  })

  test('an already-confirmed user sees the collapsed footer and the retired keys are removed', () => {
    const { storage, row } = mount('en', (seeded) => {
      seeded.setItem(SUPPORT_KEY, '1')
      for (const key of RETIRED_KEYS) seeded.setItem(key, '1')
    })
    assert.equal(row.className, 'dsh-star-foot-collapsed')
    assert.equal(row.byClass('dsh-star-foot'), undefined)
    for (const key of RETIRED_KEYS)
      assert.equal(storage.getItem(key), null, `${key} must be deleted`)
    assert.equal(storage.getItem(SUPPORT_KEY), '1', 'the v4 confirmation survives')
  })
})

describe('mountStarRow — the neutral row', () => {
  test('renders the GitHub mark and the owner/name label', () => {
    const { row } = mount('en', (seeded) => seeded.setItem(SUPPORT_KEY, '1'))
    const anchor = row.byClass('dsh-star-row')
    assert.ok(anchor, 'the neutral anchor must be inside the collapsed footer')
    assert.equal(anchor?.dataset.starNs, 'paste-dock')
    assert.equal(anchor?.target, '_blank')
    assert.equal(anchor?.rel, 'noreferrer')

    const svg = anchor?.byTag('svg')
    assert.equal(svg?.getAttribute('viewBox'), '0 0 24 24')
    assert.equal(svg?.getAttribute('aria-hidden'), 'true')
    const path = svg?.byTag('path')
    assert.equal(path?.getAttribute('fill'), 'currentColor')
    assert.ok(
      path?.getAttribute('d')?.startsWith('M12 .297c'),
      'the mark is the GitHub octicon path',
    )
    assert.equal(
      anchor?.descendants().find((el) => el.tagName === 'span')?.textContent,
      'drscrewdriver/dsh-paste-dock',
    )
  })
})

describe('mountStarRow — copy selection', () => {
  test('follows the host language prefix and falls back to English', () => {
    const ja = mount('ja')
    assert.equal(ja.row.byClass('dsh-star-ask')?.textContent, 'お役に立っていますか？')
    assert.ok(ja.row.descendants().some((element) => element.textContent === '⭐ GitHub でスター'))

    const brazilian = mount('pt-BR')
    assert.equal(brazilian.row.byClass('dsh-star-ask')?.textContent, 'Achou útil?')

    const unknown = mount('zz')
    assert.equal(unknown.row.byClass('dsh-star-ask')?.textContent, 'Finding it useful?')
  })
})
