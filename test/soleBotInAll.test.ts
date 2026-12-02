// Issue 1041: a New Chat that asks for no bot starts on All's one bot (the phone's "All with one profile in it: that
// one"), not on the server's default when that one is hidden or left out of All.
import { describe, expect, it } from 'vitest'
import { BOTS_META_KEY, rosterFromProfiles } from '../src/renderer/src/state/bots'
import { soleBotInAll } from '../src/renderer/src/state/profileGroups'
import { draftTakesBot } from '../src/renderer/src/state/workspaceTabs'

const hidden = { [BOTS_META_KEY]: { hidden: true } }
const shown = (...profiles: Record<string, unknown>[]) => rosterFromProfiles({ profiles }).bots

describe('soleBotInAll (issue 1041)', () => {
  it("names the one bot shown when the default is hidden (the issue's case)", () => {
    const bots = shown({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'foster-bot' })
    expect(bots.map(b => b.name)).toEqual(['foster-bot'])
    expect(soleBotInAll(bots, [])).toBe('foster-bot')
  })

  it('names the one bot left in All when two are shown and the other is left out', () => {
    const bots = shown({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'a' }, { name: 'b' })
    expect(soleBotInAll(bots, ['b'])).toBe('a')
    // The default shown but left out of All: All's one bot is the other.
    expect(soleBotInAll(shown({ name: 'default', is_default: true }, { name: 'a' }), ['default'])).toBe('a')
  })

  it('leaves it to the server when All holds the default alone', () => {
    expect(soleBotInAll(shown({ name: 'default', is_default: true }, { name: 'a', ui_meta: hidden }), [])).toBeNull()
    expect(soleBotInAll(shown({ name: 'default', is_default: true }, { name: 'a' }), ['a'])).toBeNull()
  })

  it('leaves it to the picker when All holds more than one', () => {
    expect(soleBotInAll(shown({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'a' }, { name: 'b' }), [])).toBeNull()
    // Every bot left out counts as none left out, as All lists them all then.
    expect(soleBotInAll(shown({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'a' }, { name: 'b' }), ['a', 'b'])).toBeNull()
  })

  it('leaves it to the server with no roster read yet, or every bot hidden', () => {
    expect(soleBotInAll(null, [])).toBeNull()
    expect(soleBotInAll(shown({ name: 'default', is_default: true, ui_meta: hidden }, { name: 'a', ui_meta: hidden }), [])).toBeNull()
  })
})

describe("draftTakesBot: the launch's draft or a link's, opened before the roster was read", () => {
  it('gives the bot to the draft while it is still that unsent draft with no bot', () => {
    expect(draftTakesBot({ id: null, draft: 3 }, 3, 'foster-bot')).toEqual({ id: null, draft: 3, profile: 'foster-bot' })
  })

  it('leaves anything else alone: another draft, a sent chat, a bot already set', () => {
    const other = { id: null, draft: 4 }
    expect(draftTakesBot(other, 3, 'foster-bot')).toBe(other)
    const sent = { id: 's1', draft: 3 }
    expect(draftTakesBot(sent, 3, 'foster-bot')).toBe(sent)
    const named = { id: null, draft: 3, profile: 'a' }
    expect(draftTakesBot(named, 3, 'foster-bot')).toBe(named)
    // A link that sent before the roster came back: its chat started on the server's default and stays there.
    const started = { id: null, draft: 3 }
    expect(draftTakesBot(started, 3, 'foster-bot', true)).toBe(started)
  })
})
