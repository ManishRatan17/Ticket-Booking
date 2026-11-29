// Help & requests: where each request stands, its title, and the order of the list.
import { test, expect } from 'vitest'
import { requestState, requestTitle, sortRequests } from './supportRequests.js'

const req = (id, status, fromAdmin, hoursAgo, extra = {}) => ({
  id,
  kind: 'question',
  status,
  lastMessage: { text: 'hi', fromAdmin, at: new Date(Date.parse('2026-11-29T06:00:00Z') - hoursAgo * 3_600_000).toISOString() },
  lastMessageAt: new Date(Date.parse('2026-11-29T06:00:00Z') - hoursAgo * 3_600_000).toISOString(),
  updatedAt: '2026-11-01T00:00:00Z',
  ...extra,
})

test('where a request stands, in plain words: whose turn it is', () => {
  expect(requestState(req(1, 'open', false, 1))).toEqual({ text: 'Waiting for the organisers', tone: 'info', yourTurn: false })
  expect(requestState(req(2, 'open', true, 1))).toEqual({ text: 'The organisers replied', tone: 'warning', yourTurn: true })
  expect(requestState(req(3, 'approved', true, 1)).text).toBe('Approved')
  expect(requestState(req(4, 'declined', true, 1)).text).toBe('Declined')
  expect(requestState(req(5, 'closed', false, 1)).text).toBe('Closed')
})

test('a title says what it is about: the kind, the extra tickets, the event', () => {
  expect(requestTitle({ kind: 'more_tickets', extraTickets: 2, eventName: 'Indie Night' })).toBe('More tickets (+2) · Indie Night')
  expect(requestTitle({ kind: 'question', eventName: null })).toBe('Question')
})

test('the list: replies waiting for you first, then requests waiting for the organisers, then finished ones; newest first in each', () => {
  const list = [req(1, 'closed', false, 1), req(2, 'open', false, 5), req(3, 'open', true, 9), req(4, 'approved', true, 2), req(5, 'open', false, 2), req(6, 'open', true, 1)]
  expect(sortRequests(list).map((r) => r.id)).toEqual([6, 3, 5, 2, 1, 4])
  expect(sortRequests()).toEqual([])
})
