// What a seat-map button says about its place: free, chosen, booked by a woman or a man, or taken (held).
import { test, expect } from 'vitest'
import { seatDescription } from './seatMap.js'

test('a berth or a seat says, in words, whether it is free, yours, and who (a woman or a man) booked it', () => {
  expect(seatDescription({ berth: true, label: 'Upper 2A', taken: false })).toBe('Berth Upper 2A, free')
  expect(seatDescription({ berth: true, label: 'Upper 2A', taken: false, chosen: true })).toBe('Berth Upper 2A, chosen')
  expect(seatDescription({ berth: true, label: 'Lower 1C', taken: true, occupant: 'female' })).toBe('Berth Lower 1C, booked by a woman')
  expect(seatDescription({ berth: false, label: '7C', taken: true, occupant: 'male' })).toBe('Seat 7C, booked by a man')
  expect(seatDescription({ berth: false, label: '7C', taken: true, occupant: 'other' })).toBe('Seat 7C, booked')
  expect(seatDescription({ berth: true, label: 'Lower 2B', taken: true, occupant: null })).toBe('Berth Lower 2B, taken')
})
