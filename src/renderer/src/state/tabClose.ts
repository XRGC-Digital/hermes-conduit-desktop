/**
 * Closing a tab from the keyboard: Delete, or Backspace (what a Mac's
 * Delete key sends), on the focused tab. A tab strip's × is the pointer's
 * and out of the tab order, since a tab list holds only tabs (WAI-ARIA's
 * closable tabs).
 */
export const closesTab = (e: { key: string }) => e.key === 'Delete' || e.key === 'Backspace'

/** What a closable tab says it answers to. */
export const CLOSE_KEYS = 'Delete Backspace'

/**
 * Closes `tab` and moves focus to the tab that takes its place, or the one
 * before it at the end, not to the page. `close` may ask first (unsaved
 * changes) and close later, or not at all: focus moves once the tab has
 * gone, and stays put when it hasn't.
 */
export async function closeAndRefocus(tab: HTMLElement, close: () => unknown): Promise<void> {
  const strip = tab.closest('[role="tablist"]')
  const tabs = () => [...(strip?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])]
  const at = tabs().indexOf(tab)
  await close()
  // React commits the removal on its own schedule: wait a few frames for the tab to go.
  for (let frame = 0; frame < 10 && tab.isConnected; frame++) await new Promise(done => requestAnimationFrame(done))
  if (tab.isConnected) return
  const left = tabs()
  left[Math.min(at, left.length - 1)]?.focus()
}
