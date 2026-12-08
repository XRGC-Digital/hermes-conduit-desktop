export const LANGUAGES: string[]
export const DESKTOP_OWN: Set<string>
export function mergeTranslations(
  strings: Record<string, Record<string, string>>,
  theirs: Record<string, Record<string, string>>,
  placeheld?: (key: string) => Record<string, string> | null
): number
