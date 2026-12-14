/**
 * A hand-rolled Document good enough for src/client/star-row-copy.ts: element
 * construction, id lookup, append/replace and event dispatch — no jsdom.
 */
export class FakeElement {
  readonly tagName: string
  className = ''
  textContent = ''
  id = ''
  href = ''
  target = ''
  rel = ''
  type = ''
  readonly children: FakeElement[] = []
  readonly dataset: Record<string, string> = {}
  readonly attributes = new Map<string, string>()
  readonly listeners = new Map<string, Array<() => void>>()
  parentNode: FakeElement | null = null

  constructor(tagName: string) {
    this.tagName = tagName.toLowerCase()
  }

  appendChild<T extends FakeElement>(child: T): T {
    child.parentNode = this
    this.children.push(child)
    return child
  }

  replaceChild(next: FakeElement, old: FakeElement): FakeElement {
    const index = this.children.indexOf(old)
    if (index < 0) throw new Error(`replaceChild: ${old.tagName} is not a child`)
    this.children[index] = next
    next.parentNode = this
    old.parentNode = null
    return old
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value)
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null
  }

  addEventListener(type: string, listener: () => void): void {
    const registered = this.listeners.get(type) ?? []
    registered.push(listener)
    this.listeners.set(type, registered)
  }

  /** Synchronously run every listener for one event type. */
  dispatch(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener()
  }

  /** Every node below this one, in document order. */
  descendants(): FakeElement[] {
    const out: FakeElement[] = []
    for (const child of this.children) out.push(child, ...child.descendants())
    return out
  }

  /** First descendant whose class list contains `name`, this element included. */
  byClass(name: string): FakeElement | undefined {
    return [this, ...this.descendants()].find((el) => el.className.split(' ').includes(name))
  }

  /** First descendant with a tag name, this element included. */
  byTag(tagName: string): FakeElement | undefined {
    return [this, ...this.descendants()].find((el) => el.tagName === tagName)
  }
}

export class FakeDocument {
  readonly documentElement = { lang: 'en' }
  readonly head = new FakeElement('head')
  readonly created: FakeElement[] = []

  createElement(tagName: string): FakeElement {
    return this.track(tagName)
  }

  createElementNS(_namespace: string, tagName: string): FakeElement {
    return this.track(tagName)
  }

  getElementById(id: string): FakeElement | null {
    return this.created.find((element) => element.id === id) ?? null
  }

  private track(tagName: string): FakeElement {
    const element = new FakeElement(tagName)
    this.created.push(element)
    return element
  }
}

/** Map-backed localStorage stand-in (getItem/setItem/removeItem/clear). */
export class FakeStorage {
  private readonly entries = new Map<string, string>()

  getItem(key: string): string | null {
    return this.entries.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.entries.set(key, String(value))
  }

  removeItem(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }

  keys(): string[] {
    return [...this.entries.keys()]
  }
}
