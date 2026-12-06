/** How far from the end a reader still counts as at the latest message. */
export const NEAR_END = 48

/** Whether a scroller is at (or within NEAR_END of) its end. */
export function atEnd(el: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END
}

/**
 * Keeps a scroller that follows its newest rows on them as its own height changes. The message box
 * grows under the chat (a longer message, a pasted text, a dock opening) and a shorter window both
 * shrink the scroller without a scroll event, which would leave the last rows under its lower edge
 * until the next reply (desktop#1341). Call the answer when the scroller goes away.
 */
export function keepEndInView(el: HTMLElement, following: () => boolean): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {}
  let height = el.clientHeight
  const watch = new ResizeObserver(() => {
    const was = height
    height = el.clientHeight
    if (height !== was && height > 0 && following()) el.scrollTop = el.scrollHeight
  })
  watch.observe(el)
  return () => watch.disconnect()
}
