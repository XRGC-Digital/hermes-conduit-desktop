import { describe, expect, it } from 'vitest'
import { dueNow, forNextLaunch, keptChat, readReopenEntries, type ReopenEntry } from '../src/shared/reopenChatWindows'
import { chatWindowRequest, openedChatWindow } from '../src/shared/chatWindows'

const A = 'https://a.example'
const B = 'https://b.example'
const entry = (id: string, host = A, extra: Partial<ReopenEntry['chat']> = {}): ReopenEntry => ({ chat: { id, host, ...extra } })

describe('reopening chat windows after a quit (issue 931)', () => {
  it('keeps a chat window but not the call window, a docked pane, a draft-less fresh chat or one with no dashboard', () => {
    expect(keptChat({ id: 's1', host: A, profile: 'furina', title: 'Plans', author: 'Furina', botChat: true, draft: 'x', reopened: true })).toEqual({
      id: 's1',
      host: A,
      profile: 'furina',
      title: 'Plans',
      author: 'Furina',
      botChat: true
    })
    expect(keptChat({ id: 'live-call', host: A, call: true })).toBeNull()
    expect(keptChat({ id: 's1', host: A, docked: true })).toBeNull()
    expect(keptChat({ id: 'p', host: A, fresh: true })).toBeNull()
    expect(keptChat({ id: 's1' })).toBeNull()
  })

  it('keeps the lineage root of a chat window through to the next launch (issue 3658)', () => {
    const opened = openedChatWindow({ id: 's2', profile: 'coder', title: 'Plans', lineageRoot: 's0', draft: 'x' }, A, false)
    expect(opened).toEqual({ host: A, id: 's2', profile: 'coder', title: 'Plans', author: undefined, lineageRoot: 's0' })
    expect(keptChat(opened)).toEqual({ id: 's2', host: A, profile: 'coder', title: 'Plans', lineageRoot: 's0' })
    expect(openedChatWindow({ id: 'live-call' }, A, true)).toEqual({ host: A, id: 'live-call', profile: undefined, title: undefined, author: undefined, call: true, fresh: true })
  })

  it('reads the stored list, each chat once, with its place, leaving out what it cannot use', () => {
    const read = readReopenEntries([
      { chat: { id: 's1', host: A, title: 'One' }, place: { x: 10, y: 20, width: 600, height: 700, maximized: true } },
      { chat: { id: 's1', host: A } },
      { chat: { id: 's1', host: B } },
      { chat: { id: 'live-call', host: A, call: true } },
      { chat: { id: 's2', host: A, lineageRoot: 's0' }, place: { x: 'no' } },
      { chat: { host: A } },
      'junk',
      null
    ])
    expect(read).toEqual([
      { chat: { id: 's1', host: A, title: 'One' }, place: { x: 10, y: 20, width: 600, height: 700, maximized: true } },
      { chat: { id: 's1', host: B } },
      { chat: { id: 's2', host: A, lineageRoot: 's0' } }
    ])
    expect(readReopenEntries({})).toEqual([])
    expect(readReopenEntries(Array.from({ length: 10 }, (_, i) => ({ chat: { id: `s${i}`, host: A } })))).toHaveLength(6)
  })

  it('keeps the open windows, then the ones not reopened yet while their dashboard is saved', () => {
    const open = [entry('s1')]
    const waiting = [entry('s1'), entry('s2', B), entry('s3', 'https://gone.example')]
    expect(forNextLaunch(open, waiting, [A, B]).map(e => e.chat.id)).toEqual(['s1', 's2'])
  })

  it('opens the waiting windows whose dashboard is on screen or kept beside it', () => {
    const { due, rest } = dueNow([entry('s1'), entry('s2', B)], [A])
    expect(due.map(e => e.chat.id)).toEqual(['s1'])
    expect(rest.map(e => e.chat.id)).toEqual(['s2'])
  })

  it('carries the reopened mark to the window in its page address', () => {
    const hash = `#chat=${encodeURIComponent(JSON.stringify({ id: 's1', host: A, reopened: true }))}`
    expect(chatWindowRequest(hash)).toEqual({ id: 's1', host: A, profile: undefined, title: undefined, author: undefined, reopened: true })
  })
})
