import { useCallback, useEffect, useRef, useState } from 'react'
import { gateway } from '../gateway'
import { isNeedsYouRequest, type PendingRequest } from '../../../shared/ipc'
import { noteRequests, takeCancel } from './expiredQuestions'
import { WAITING_CHANGED } from './lockAnswer'
import { waitingFromResponse, waitingPath, waitingPollDelay, type WaitingRow } from './needsYou'

/** The approvals and questions waiting on this window, as the main process holds them; `all` adds the screen install's sudo asks. */
export function useRequests(all = false): PendingRequest[] {
  const [requests, setRequests] = useState<PendingRequest[]>([])
  useEffect(() => {
    const take = (list: PendingRequest[]) => {
      // Remembered, so a question whose wait runs out keeps its card (expiredQuestions.ts).
      noteRequests(list)
      setRequests(all ? list : list.filter(isNeedsYouRequest))
    }
    const off = window.conduit.onRequests(take)
    const offCancel = window.conduit.onEvent(event => {
      if (event.type === 'request.cancel') takeCancel(event.payload)
    })
    void window.conduit.requests().then(take)
    return () => {
      off()
      offCancel()
    }
  }, [all])
  return requests
}

/**
 * Every profile's waiting list from the Conduit plugin, read every 20 s
 * while the window is on screen (every 4 s while a relayed question's card
 * shows, so an answer from another device clears it, issue 1011) and when a
 * turn ends. A host without the
 * plugin (or one too old for the list) answers 404 once and isn't asked again.
 */
export function useWaiting(connected: boolean, profiles: readonly string[]) {
  const [rows, setRows] = useState<WaitingRow[]>([])
  const [available, setAvailable] = useState(true)
  const unavailable = useRef(false)
  const byProfile = useRef(new Map<string, WaitingRow[]>())
  /** Reads in a row that failed, to back the quick poll off. */
  const failedReads = useRef(0)
  const latest = useRef<WaitingRow[]>([])
  const profileKey = profiles.join('\n')

  const read = useCallback(async () => {
    if (unavailable.current || document.hidden) return
    const names = profileKey ? profileKey.split('\n') : ['']
    let failed = false
    await Promise.all(
      names.map(async name => {
        try {
          const body = await gateway.http('GET', waitingPath(name || undefined))
          byProfile.current.set(name, waitingFromResponse(body, name || undefined))
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          if (/\b404\b|Not Found/i.test(message)) {
            unavailable.current = true
            setAvailable(false)
          }
          // Otherwise quiet: the profile keeps what it showed.
          failed = true
        }
      })
    )
    for (const name of [...byProfile.current.keys()]) if (!names.includes(name)) byProfile.current.delete(name)
    const all = [...byProfile.current.values()].flat().sort((a, b) => b.at - a.at)
    failedReads.current = failed ? failedReads.current + 1 : 0
    latest.current = all
    setRows(all)
  }, [profileKey])

  useEffect(() => {
    if (!connected) return
    let timer: ReturnType<typeof setTimeout> | null = null
    let stopped = false
    // Whatever asked for a read, the next one is timed from its rows: a card that just appeared speeds the poll up.
    const run = async () => {
      await read()
      if (stopped) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void run(), waitingPollDelay(latest.current, failedReads.current))
    }
    void run()
    const onVisible = () => {
      if (!document.hidden) void run()
    }
    document.addEventListener('visibilitychange', onVisible)
    const onChanged = () => void run()
    window.addEventListener(WAITING_CHANGED, onChanged)
    let soon: ReturnType<typeof setTimeout> | null = null
    const off = window.conduit.onEvent(event => {
      if (event.type === 'message.complete' || event.type === 'request.cancel') {
        if (soon) clearTimeout(soon)
        soon = setTimeout(() => void run(), 800)
      }
    })
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(WAITING_CHANGED, onChanged)
      off()
      if (soon) clearTimeout(soon)
    }
  }, [connected, read])

  return { rows: available ? rows : [], available, refresh: read }
}
