/**
 * The menu in the header of a chat in a window of its own (issue 448, desktop issue 1244): the chat list row's lines, in
 * its order, from the same builder (`chatMenuItems`). The window has no list, so it reads what a line needs itself:
 * the host's chat categories, the chat's Done and mute marks, its projects.
 *
 * Left out, each for a reason of this window:
 * - Open Beside, Open in New Tab and Open in New Window put a chat in the main window's column, its tab strip or a window
 *   of its own; this chat is in a window of its own, and Open in Main Window is its header's button.
 * - Archive and Pin: the window has no list row, so it can't tell a pinned chat from an unpinned one (Pin switches), and
 *   Archive's busy checks and saved pin order are the list's.
 * - Star and Mark as unread are marks the main window keeps on this computer and writes whole; a mark written here would be
 *   lost the next time it saves.
 */
import { useMemo } from 'react'
import { t } from '@shared/i18n'
import type { HeaderMenuItem } from '../components/HeaderMenu'
import { tellChatMoved } from '../components/ChatFolder'
import { gateway, shownHostHttp } from '../gateway'
import { categoryStep, chatMenuItems } from './chatMenu'
import { forgetChatCategory, useChatCategories } from './chatCategories'
import { isDone, useChatDone } from './chatDone'
import { muteOf, useChatMute } from './chatMute'
import { exportChat } from './chatExport'
import { moveChat, mutateSession } from './chatActions'
import { ask, askText, tell } from './dialogs'
import { loadPins, savePins, withoutChat } from './pinnedReplies'
import { parseProjects } from './projects'
import { copyToClipboard } from './sessionRef'
import type { ChatRow } from './chats'

const doneHttp = (method: 'GET' | 'POST', path: string, body?: unknown) => gateway.http(method, path, body)
const muteHttp = (method: 'GET' | 'PUT', path: string, body?: unknown) => gateway.http(method, path, body)
const muteFailed = (reason: string) => void tell(t('Couldn’t change this chat’s notifications: {reason}', { reason }))

export interface WindowChatMenuChat {
  /** The chat's stored id; the window offers a menu once it has one. */
  id: string | null | undefined
  profile?: string
  title: string
  lineageRoot?: string
  host: string
  connected: boolean
  sessionAuthority: boolean
  /** The chat is one a menu can act on: not docked, not a Bot Chat, not a workstream. */
  on: boolean
  /** Renamed from this menu: the window shows the new name. */
  onRenamed: (name: string) => void
}

export function useWindowChatMenu({ id, profile, title, lineageRoot, host, connected, sessionAuthority, on, onRenamed }: WindowChatMenuChat): HeaderMenuItem[] | undefined {
  const active = on && !!id && connected
  const categoriesHttp = useMemo(() => shownHostHttp(host), [host])
  const categories = useChatCategories(host, connected, categoriesHttp)
  const profiles = useMemo(() => [profile ?? 'default'], [profile])
  const chatDone = useChatDone(doneHttp, active, profiles, '', host)
  const chatMute = useChatMute(muteHttp, active, profiles, '', host, muteFailed)
  if (!active || !id) return undefined
  const row: ChatRow = { id, title, profile, lineageRoot, pinned: false }
  const failed = (e: unknown) => void tell(t('Couldn’t change “{title}”: {reason}', { title, reason: e instanceof Error ? e.message : String(e) }))
  return chatMenuItems(row, {
    done: chatDone.available ? { on: isDone(chatDone.marks, row), toggle: () => chatDone.toggle(row) } : undefined,
    mute: chatMute.available ? { now: muteOf(chatMute.mutes, row), set: seconds => chatMute.setMute(row, seconds) } : undefined,
    category: categoryStep(categories, row, () => askText(t('New Category'), '', { confirm: t('Create'), maxLength: 40 })),
    rename: async () => {
      const name = (await askText(t('Rename'), title))?.trim()
      if (!name || name === title) return
      try {
        await mutateSession(gateway.http, id, profile, { title: name })
        onRenamed(name)
      } catch (e) {
        failed(e)
      }
    },
    move: {
      targets: async () => {
        const response = await gateway.rpc('projects.tree', profile && profile !== 'default' ? { preview_limit: 0, profile } : { preview_limit: 0 })
        return parseProjects(response).flatMap(p => (!p.isHome && p.path ? [{ id: p.id, title: p.title, path: p.path }] : []))
      },
      to: target =>
        void moveChat(gateway.rpc, gateway.http, id, profile, target.path, sessionAuthority).then(tellChatMoved, e =>
          tell(t('Couldn’t move “{title}” to {project}: {reason}', { title, project: target.title, reason: e instanceof Error ? e.message : String(e) }))
        )
    },
    copy: copyToClipboard,
    exportChat: () => void exportChat(id, profile, title, tell),
    remove: async () => {
      if (!(await ask(`${t('Delete conversation?')}\n\n${t('This permanently deletes the conversation and cannot be undone.')}`, { confirm: t('Delete'), destructive: true }))) return
      try {
        await mutateSession(gateway.http, id, profile, null)
        // A deleted chat's pinned replies go with it, as from its row; the main window reads them again when this one closes.
        savePins(host, withoutChat(loadPins(host), profile, id))
        // Its category too (issue 3658); the main window hears the change.
        forgetChatCategory(host, row, gateway.http)
        window.close()
      } catch (e) {
        failed(e)
      }
    }
  })
}
