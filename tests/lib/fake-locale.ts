/**
 * Host `locale` service double: keeps the registered dictionaries, records who
 * subscribed, and honours the active-locale switch the way the host does.
 */
export interface LocaleRegistration {
  ns: string
  locale: string
  dict: Record<string, string>
}

export class FakeLocaleService {
  readonly registrations: LocaleRegistration[] = []
  readonly subscribers = new Set<() => void>()
  readonly dictionaries = new Map<string, Map<string, string>>()
  active = 'en'
  revision = 1
  /** When set, register() throws it (a second bundle instance may be refused). */
  refuseRegistration: Error | null = null

  register(ns: string, locale: string, dict: Record<string, string>): unknown {
    if (this.refuseRegistration) throw this.refuseRegistration
    this.registrations.push({ ns, locale, dict })
    this.dictionaries.set(`${ns}:${locale}`, new Map(Object.entries(dict)))
    this.revision += 1
    return undefined
  }

  bind(ns: string): (key: string, params?: Record<string, unknown>) => string {
    // The host resolves the ACTIVE locale on every call, so a live switch must
    // be visible to an already-bound translator.
    return (key: string) => this.lookup(ns, this.active, key)
  }

  getSnapshot(): { active: string; revision: number } {
    return { active: this.active, revision: this.revision }
  }

  subscribe(listener: () => void): () => void {
    this.subscribers.add(listener)
    return () => this.subscribers.delete(listener)
  }

  setActive(locale: string): void {
    this.active = locale
    this.revision += 1
    for (const listener of [...this.subscribers]) listener()
  }

  dictionaryFor(locale: string): Map<string, string> | undefined {
    return this.dictionaries.get(`dsh-paste-dock:${locale}`)
  }

  private lookup(ns: string, locale: string, key: string): string {
    return this.dictionaries.get(`${ns}:${locale}`)?.get(key) ?? key
  }
}
