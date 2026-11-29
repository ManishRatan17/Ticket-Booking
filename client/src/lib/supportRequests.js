// "Help & requests": my requests as cards, the ones still going first. Each says where it stands in plain
// words (who has to answer next) and shows the latest message.
//   open, my message last         → "Waiting for the organisers"
//   open, the organisers' last    → "The organisers replied"     (your turn: highlighted)
//   approved / declined / closed  → that outcome
// Open ones first (the organisers' reply before the ones still waiting), then the rest, newest first.
import { KIND_TEXT } from './supportText.js'

export function requestState(r) {
  if (r.status === 'open') {
    return r.lastMessage?.fromAdmin ? { text: 'The organisers replied', tone: 'warning', yourTurn: true } : { text: 'Waiting for the organisers', tone: 'info', yourTurn: false }
  }
  if (r.status === 'approved') return { text: 'Approved', tone: 'success', yourTurn: false }
  if (r.status === 'declined') return { text: 'Declined', tone: 'danger', yourTurn: false }
  return { text: 'Closed', tone: 'info', yourTurn: false }
}

export function requestTitle(r) {
  const what = KIND_TEXT[r.kind] ?? r.kind
  const extra = r.kind === 'more_tickets' && r.extraTickets ? ` (+${r.extraTickets})` : ''
  return r.eventName ? `${what}${extra} · ${r.eventName}` : `${what}${extra}`
}

const latest = (r) => new Date(r.lastMessageAt ?? r.updatedAt).getTime()

export function sortRequests(requests = []) {
  const rank = (r) => (r.status !== 'open' ? 2 : requestState(r).yourTurn ? 0 : 1)
  return [...requests].sort((a, b) => rank(a) - rank(b) || latest(b) - latest(a))
}
