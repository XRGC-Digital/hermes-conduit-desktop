// Issue 1041: with the server's default bot hidden and one bot left shown, a New Chat that asks for no bot starts
// on the shown one, not on the hidden default.
import { describe, expect, it } from 'vitest'
import { BOTS_META_KEY, rosterFromProfiles, soleShownBot } from '../src/renderer/src/state/bots'

const hidden = { [BOTS_META_KEY]: { hidden: true } }
const roster = (...profiles: Record<string, unknown>[]) => rosterFromProfiles({ profiles })

describe('soleShownBot (issue 1041)', () => {
  it('names the one bot shown when the default is hidden', () => {
    const r = roster({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'foster-bot' })
    expect(r.bots.map(b => b.name)).toEqual(['foster-bot'])
    expect(soleShownBot(r)).toBe('foster-bot')
  })

  it('leaves it to the server while the default is shown', () => {
    expect(soleShownBot(roster({ name: 'default', is_default: true }, { name: 'foster-bot', ui_meta: hidden }))).toBeNull()
    expect(soleShownBot(roster({ name: 'default', is_default: true }))).toBeNull()
  })

  it('leaves it to the picker when more than one bot is shown', () => {
    expect(soleShownBot(roster({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'a' }, { name: 'b' }))).toBeNull()
  })

  it('leaves it to the server with no roster read yet, or every bot hidden', () => {
    expect(soleShownBot(null)).toBeNull()
    expect(soleShownBot(roster({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'a', ui_meta: hidden }))).toBeNull()
  })
})
