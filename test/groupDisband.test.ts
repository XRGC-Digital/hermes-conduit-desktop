// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { disbandWarning } from '../src/renderer/src/state/groups'
import { renderHook, settle } from './hookHarness'

const gw = vi.hoisted(() => ({
  rpc: vi.fn(),
  http: vi.fn()
}))
vi.mock('../src/renderer/src/gateway', () => ({ gateway: gw, GatewayError: class extends Error {} }))

import { disbandRoom, readRoomChatsKept, useRooms } from '../src/renderer/src/state/useGroups'

const methods = ['groups.list', 'groups.create', 'groups.state', 'groups.send', 'groups.log', 'groups.disband']

beforeEach(() => {
  gw.rpc.mockReset()
  gw.http.mockReset()
  localStorage.clear()
})

describe('disbanding a group chat from the list (desktop#1171)', () => {
  it('calls groups.disband with the room id', async () => {
    gw.rpc.mockResolvedValue({ tombstone: {} })
    await disbandRoom('r1')
    expect(gw.rpc).toHaveBeenCalledWith('groups.disband', { room_id: 'r1' })
  })

  it('reads the room list again after it, so the row goes', async () => {
    const calls: string[] = []
    gw.rpc.mockImplementation(async (method: string) => {
      calls.push(method)
      return method === 'groups.capabilities' ? { methods } : method === 'groups.list' ? { rooms: [] } : {}
    })
    const hook = renderHook(() => useRooms(true, ''), undefined as never)
    await settle()
    expect(hook.result().capabilities?.canDisband).toBe(true)
    calls.length = 0
    await hook.result().disband('r1')
    expect(calls).toEqual(['groups.disband', 'groups.capabilities', 'groups.list'])
    hook.unmount()
  })

  it('throws a refusal and does not read the list as if it worked', async () => {
    const calls: string[] = []
    gw.rpc.mockImplementation(async (method: string) => {
      calls.push(method)
      if (method === 'groups.disband') throw new Error('Not allowed')
      return method === 'groups.capabilities' ? { methods } : { rooms: [] }
    })
    const hook = renderHook(() => useRooms(true, ''), undefined as never)
    await settle()
    calls.length = 0
    await expect(hook.result().disband('r1')).rejects.toThrow('Not allowed')
    expect(calls).toEqual(['groups.disband'])
    hook.unmount()
  })

  it('reads whether the host keeps its members’ sessions from the plugin, and says no when it can’t tell', async () => {
    gw.http.mockResolvedValueOnce({ room_chats_kept: true })
    expect(await readRoomChatsKept()).toBe(true)
    gw.http.mockResolvedValueOnce({ room_chats_kept: 'yes' })
    expect(await readRoomChatsKept()).toBe(false)
    gw.http.mockRejectedValueOnce(new Error('offline'))
    expect(await readRoomChatsKept()).toBe(false)
  })

  it('warns as the phone does: by whether another Hermes has a member and whether sessions are kept', () => {
    const own = [{ memberId: 'a' }]
    const peers = [{ memberId: 'a' }, { memberId: 'b', peer: true }]
    expect(disbandWarning(own, false)).toBe("The room, its history, and every member's session end permanently. This cannot be undone.")
    expect(disbandWarning(own, true)).toBe("The room and its history end permanently. Your Hermes is set to keep its members' sessions. This cannot be undone.")
    expect(disbandWarning(peers, false)).toBe("The room ends for everyone, and your agents' sessions for it are deleted. Agents on other people's Hermes keep theirs. This cannot be undone.")
    expect(disbandWarning(peers, true)).toBe("The room ends for everyone. Your Hermes is set to keep your agents' sessions for it, and agents on other people's Hermes keep theirs. This cannot be undone.")
  })
})
