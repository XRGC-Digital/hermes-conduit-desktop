/**
 * A message that answers the questions Hermes stopped waiting for in a chat (the "No longer active" card's choices
 * quote one into the composer). The kept card goes with the send (`clearExpired`), and the plugin's own rows for those
 * questions go the way Dismiss question takes them: its Work question is dismissed, and its relayed card is settled.
 * Left alone they stay in the chat's asked-question bar and as cards, offering to answer what the message answered.
 */
import { gateway } from '../gateway'
import { clearExpired, type ExpiredQuestion } from './expiredQuestions'
import { WAITING_CHANGED } from './lockAnswer'
import { askedInChat, clarifyQuestions, noteRowSettled, type WaitingRow } from './needsYou'
import { WORK, answerRequest, canDismiss, workPath, type QuestionAnswer, type WorkQuestion } from './work'

/** A Work question's answer or dismissal, as the Work panel and the chat's asked-question bar post it. */
export function postQuestionAnswer(question: WorkQuestion, given: QuestionAnswer, profile?: string): Promise<unknown> {
  const { action, body } = answerRequest(given)
  return gateway.http('POST', workPath(`${WORK}/${encodeURIComponent(question.id)}/${action}`, profile), body)
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).join(' ')

/** The wordings of a kept card's questions still open: not dismissed, not locked before its wait ended. */
function openWordings(entry: ExpiredQuestion): string[] {
  return clarifyQuestions(entry.request.params)
    .filter(q => !(q.qid in entry.locked) && !entry.dismissed?.includes(q.question.trim()))
    .map(q => words(q.question))
}

/**
 * Settles the plugin's rows for the questions on kept cards a message just answered, within the chat that asked
 * (`ids`, its live and stored ids) and its profile. A Work question is dismissed through the plugin; a relayed card
 * is settled once every question on it was answered. A refused dismissal leaves its question for Dismiss question.
 */
export async function settleAnswered(cleared: readonly ExpiredQuestion[], rows: readonly WaitingRow[], profile: string | undefined, ids: readonly (string | null | undefined)[]): Promise<void> {
  const answered = new Set(cleared.flatMap(openWordings))
  if (!answered.size) return
  const dismissals: Promise<unknown>[] = []
  let settled = false
  for (const row of askedInChat(rows, profile, ids)) {
    const question = row.question
    if (!question || !canDismiss(question) || !answered.has(words(question.text))) continue
    dismissals.push(postQuestionAnswer(question, { kind: 'dismiss' }, row.profile).then(() => (settled = true), () => undefined))
  }
  const name = profile && profile !== 'default' ? profile : ''
  const own = new Set(ids.filter((id): id is string => !!id))
  for (const row of rows) {
    const decision = row.decision
    if (!decision || (row.profile && row.profile !== 'default' ? row.profile : '') !== name || !row.sessionIds.some(id => own.has(id))) continue
    if (!decision.questions.every(q => answered.has(words(q.question)))) continue
    noteRowSettled(decision.requestId)
    settled = true
  }
  await Promise.all(dismissals)
  if (settled) window.dispatchEvent(new Event(WAITING_CHANGED))
}

/**
 * Runs a send in a chat, and once it went out, takes the chat's kept questions off the screen and the plugin's rows
 * for them settled. The chat is the one the send began in, not whichever is on screen when it lands; a refused send
 * (`false`) changes nothing.
 */
export async function sendAnswering<T>(
  chat: { liveId?: string | null; ids: readonly (string | null | undefined)[]; profile?: string; rows: readonly WaitingRow[] },
  send: () => Promise<T>
): Promise<T> {
  const { liveId, ids, profile, rows } = chat
  const sent = await send()
  if (sent === false) return sent
  void settleAnswered(clearExpired(liveId), rows, profile, ids)
  return sent
}
