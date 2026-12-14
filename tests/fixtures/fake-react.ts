/**
 * Minimal React stand-in: only useSyncExternalStore, with the call recorded so
 * a suite can prove which subscribe/getSnapshot pair the hook passed down.
 */
export interface FakeReactCall {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => unknown
  getServerSnapshot?: () => unknown
}

export let lastCall: FakeReactCall | null = null

export function useSyncExternalStore<T>(
  subscribe: (listener: () => void) => () => void,
  getSnapshot: () => T,
  getServerSnapshot?: () => T,
): T {
  lastCall =
    getServerSnapshot === undefined
      ? { subscribe, getSnapshot }
      : { subscribe, getSnapshot, getServerSnapshot }
  return getSnapshot()
}

export function resetFakeReact(): void {
  lastCall = null
}
