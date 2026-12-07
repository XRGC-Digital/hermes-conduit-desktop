/**
 * The merge step of scripts/import-ios-strings.mjs, apart from the file reading
 * so a test can run it.
 */
export const LANGUAGES = ['de', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'pl', 'pt-BR', 'ru', 'tr', 'zh-Hans', 'zh-Hant']

/**
 * Keys whose desktop meaning differs from the iPhone app's same English text. The
 * import leaves them alone, or its iPhone value would win on every re-run.
 *   Work: the iPhone app's saved-place category (職場, 직장: workplace). The desktop's
 *         is the Work panel tab and Edit Bot > Work, the bot's workstreams (#1429).
 *         Add a key here only after checking where the desktop uses it.
 */
export const DESKTOP_OWN = new Set(['Work'])

/**
 * Copies `theirs` (key -> language -> text) into `strings` in place, for the keys
 * `strings` has. `placeheld(key)` gives a placeholder-shaped match or null.
 * Returns how many translations changed.
 */
export function mergeTranslations(strings, theirs, placeheld = () => null) {
  let copied = 0
  const fills = {}
  for (const key of Object.keys(strings)) {
    if (DESKTOP_OWN.has(key)) continue
    for (const language of LANGUAGES) {
      // A match by placeholders only fills a gap: the same words can mean something else there.
      const exact = theirs[key]?.[language]
      const value = exact ?? (strings[key][language] ? undefined : (fills[key] ??= placeheld(key) ?? {})[language])
      if (value && strings[key][language] !== value) {
        strings[key][language] = value
        copied++
      }
    }
  }
  return copied
}
