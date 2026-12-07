/**
 * Up and Down in the message box recall what was sent from it, as a shell's history does
 * (desktop#1403). The box has text most of the time, so Up recalls when the caret is at the
 * very start (an empty box included): on a longer draft, Up first walks the caret up its lines
 * as it always has, and recalls only once it is at the start. Down, from the end of a recalled
 * message, goes to the next newer one and last back to the draft that was being typed.
 */
const LIMIT = 50

interface Browse {
  /** Index into the sent list that is on screen; the list's length is the draft itself. */
  at: number
  /** What was typed before the first Up. */
  draft: string
  /** The text this step put in the box: an edit since then ends the walk. */
  shown: string
}

const sent = new Map<string, string[]>()
const browsing = new Map<string, Browse>()

/** Notes a message that went from the chat's box (words only; files and replies are not recalled). */
export function noteSent(key: string, text: string): void {
  browsing.delete(key)
  if (!text.trim()) return
  const list = sent.get(key) ?? []
  if (list[list.length - 1] === text) return
  list.push(text)
  if (list.length > LIMIT) list.shift()
  sent.set(key, list)
}

/** The box's next text for an Up (-1) or Down (1) press, or null to leave the key to the field. */
export function recallStep(key: string, text: string, step: -1 | 1, caret: { start: number; end: number }): string | null {
  const list = sent.get(key)
  if (!list?.length) return null
  const walk = browsing.get(key)
  const walking = walk && walk.shown === text ? walk : undefined
  if (step === -1) {
    if (caret.start !== 0 || caret.end !== 0) return null
    const from = walking ? walking.at : list.length
    if (from === 0) return null
    const next = list[from - 1]!
    browsing.set(key, { at: from - 1, draft: walking ? walking.draft : text, shown: next })
    return next
  }
  if (!walking || caret.start !== text.length || caret.end !== text.length) return null
  const next = walking.at + 1 >= list.length ? walking.draft : list[walking.at + 1]!
  if (walking.at + 1 >= list.length) browsing.delete(key)
  else browsing.set(key, { ...walking, at: walking.at + 1, shown: next })
  return next
}

/** For tests. */
export function clearComposerHistory(): void {
  sent.clear()
  browsing.clear()
}
