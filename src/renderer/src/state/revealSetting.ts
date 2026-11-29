/**
 * Lands on a setting Settings search found: once its row is drawn (a page
 * that reads Hermes first draws its rows a moment later), scrolls it into
 * view, marks it for a moment, and moves focus to its control, so a screen
 * reader says the setting and the keyboard is on it.
 */

/** How long to wait for a page's rows before landing on what's there. */
const WAIT_MS = 4000
/** How long a page draws nothing before a fallback is taken. */
const SETTLE_MS = 350
/** How long the row stays marked. */
export const FOUND_MS = 2400

const FOCUSABLE = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

const anchor = (pane: HTMLElement, id: string) => pane.querySelector<HTMLElement>(`[data-setting="${CSS.escape(id)}"]`)

/**
 * The control a found row's keyboard and screen reader land on: its own, or
 * the first one just after it (a `<dt>`'s beside it, a heading's under it).
 */
function controlOf(row: HTMLElement): HTMLElement | null {
  if (row.matches(FOCUSABLE)) return row
  let el: Element | null = row
  for (let step = 0; el && step < 3; step++, el = el.nextElementSibling) {
    const control = el.matches(FOCUSABLE) && el !== row ? (el as HTMLElement) : el.querySelector<HTMLElement>(FOCUSABLE)
    if (control) return control
  }
  return null
}

function land(row: HTMLElement): () => void {
  // A tab (Capabilities' Tools) opens as it's found.
  if (row.getAttribute('role') === 'tab' && row.getAttribute('aria-selected') !== 'true') row.click()
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  row.scrollIntoView?.({ block: 'center', behavior: still ? 'auto' : 'smooth' })
  const marked = [row, ...(row.tagName === 'DT' && row.nextElementSibling instanceof HTMLElement ? [row.nextElementSibling] : [])]
  for (const el of marked) el.classList.add('setting-found')
  // A heading is read itself, then Tab goes on into its rows.
  const control = /^H[1-6]$/.test(row.tagName) ? null : controlOf(row)
  if (control) control.focus({ preventScroll: true })
  else {
    // Nothing to press in it (a heading): the row itself takes focus, so it's read.
    if (!row.hasAttribute('tabindex')) row.setAttribute('tabindex', '-1')
    row.focus({ preventScroll: true })
  }
  const timer = window.setTimeout(() => marked.forEach(el => el.classList.remove('setting-found')), FOUND_MS)
  return () => {
    window.clearTimeout(timer)
    marked.forEach(el => el.classList.remove('setting-found'))
  }
}

/**
 * Lands on the first of `ids` drawn in `pane`: the setting, else where it
 * falls back to. The setting is taken as soon as it's drawn; a fallback once
 * the page has stopped drawing for a moment (its rows have arrived, and the
 * setting isn't among them: another voice mode's, a switch that's off). A
 * page that draws in two goes (its own rows, then Hermes' answer) can bring
 * the setting after its fallback was taken: within the first few seconds
 * it's landed on then. With nothing drawn after a few seconds, or no setting
 * asked for (a page found by its name), the page's title takes focus.
 * Returns a stop, for a page left before then.
 */
export function revealSetting(pane: HTMLElement, ids: readonly string[]): () => void {
  let undo: (() => void) | null = null
  let done = false
  let settle = 0
  /** Landed on a fallback: the setting itself is still taken if it comes. */
  let onFallback = false
  const stop = () => {
    done = true
    observer.disconnect()
    window.clearTimeout(settle)
    window.clearTimeout(timeout)
  }
  const finish = (row: HTMLElement | null) => {
    onFallback = Boolean(row) && ids.length > 0 && row !== anchor(pane, ids[0]!)
    if (onFallback) {
      // Keep watching for the setting until the wait is up.
      done = true
      window.clearTimeout(settle)
    } else stop()
    if (row) undo = land(row)
    else {
      const title = pane.querySelector<HTMLElement>('h1')
      if (!title) return
      title.setAttribute('tabindex', '-1')
      title.focus({ preventScroll: true })
    }
  }
  const drawn = () => ids.map(id => anchor(pane, id)).find(Boolean) ?? null
  const look = () => {
    if (onFallback) {
      const row = anchor(pane, ids[0]!)
      if (!row) return
      onFallback = false
      stop()
      undo?.()
      undo = land(row)
      return
    }
    if (done) return
    // A page of its own: its title.
    if (!ids.length) return finish(null)
    const row = anchor(pane, ids[0]!)
    if (row) return finish(row)
    window.clearTimeout(settle)
    settle = window.setTimeout(() => {
      const fallback = drawn()
      if (fallback) finish(fallback)
    }, SETTLE_MS)
  }
  const observer = new MutationObserver(look)
  observer.observe(pane, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-setting'] })
  const timeout = window.setTimeout(() => {
    if (onFallback) {
      onFallback = false
      stop()
    } else if (!done) {
      finish(drawn())
      // The wait is up: no later setting to watch for.
      onFallback = false
      stop()
    }
  }, WAIT_MS)
  look()
  return () => {
    stop()
    undo?.()
  }
}
