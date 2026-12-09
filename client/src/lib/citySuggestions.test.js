// The search box's suggestions: which routes and trains show up for the text typed so far.
import { test, expect } from 'vitest'
import { cityMatches, servicesLine, suggestCities } from './citySuggestions.js'

const at = (day) => `2026-12-${String(day).padStart(2, '0')}T04:30:00Z` // 10:00 in India
const train = (number, name, day) => ({ number, name, nextDeparture: at(day) })
const ROUTES = [
  { from: 'Mumbai', to: 'Pune', trips: 3, nextDeparture: at(3), trains: [train('12123', 'Deccan Queen', 3), train('11007', 'Deccan Express', 4), train('12127', 'Intercity', 5)] },
  { from: 'Pune', to: 'Mumbai', trips: 1, nextDeparture: at(4), trains: [train('12124', 'Deccan Queen', 4)] },
  { from: 'Pune', to: 'Goa', trips: 1, nextDeparture: at(6), trains: [train('12779', 'Goa Express', 6)] },
  { from: 'Navi Mumbai', to: 'Panvel', trips: 1, nextDeparture: at(7), trains: [train('90001', 'Harbour Local', 7)] },
]
const labels = (options) => options.map((o) => o.label)

test('a city matches from the start of the name or of any word, in any letter case', () => {
  expect(cityMatches('Pune', 'pu')).toBe(true)
  expect(cityMatches('Navi Mumbai', 'mum')).toBe(true)
  expect(cityMatches('Navi Mumbai', 'NAVI M')).toBe(true)
  expect(cityMatches('Pune', 'une')).toBe(false) // not from the middle of a word
  expect(cityMatches('Pune', '  ')).toBe(true) // nothing typed: everything
})

test('From, nothing typed: the routes, soonest first, with their trains (no train-only rows)', () => {
  const options = suggestCities(ROUTES, { field: 'from', text: '' })
  expect(labels(options)).toEqual(['Mumbai → Pune', 'Pune → Mumbai', 'Pune → Goa', 'Navi Mumbai → Panvel'])
  expect(options[0]).toMatchObject({ type: 'route', from: 'Mumbai', to: 'Pune', meta: '3 trips', detail: '12123 Deccan Queen, 11007 Deccan Express +1 more' })
  expect(options[1].meta).toBe('1 trip')
})

test('From "pun": the routes leaving Pune, each showing its trains', () => {
  const options = suggestCities(ROUTES, { field: 'from', text: 'pun' })
  expect(labels(options)).toEqual(['Pune → Mumbai', 'Pune → Goa'])
  expect(options.map((o) => o.detail)).toEqual(['12124 Deccan Queen', '12779 Goa Express'])
})

test('a train by its name or number: "deccan" finds every Deccan train (soonest first) with its route', () => {
  const options = suggestCities(ROUTES, { field: 'from', text: 'deccan' })
  expect(labels(options)).toEqual(['12123 Deccan Queen', '11007 Deccan Express', '12124 Deccan Queen']) // 3 Dec, then the two on 4 Dec
  expect(options[0]).toMatchObject({ type: 'service', icon: 'train', from: 'Mumbai', to: 'Pune', detail: 'Mumbai → Pune · next 3 Dec' })
  expect(labels(suggestCities(ROUTES, { field: 'from', text: '1277' }))).toEqual(['12779 Goa Express'])
  expect(suggestCities(ROUTES, { field: 'from', text: 'd' })).toEqual([]) // one letter: no train search (and no city)
})

test('To: only the routes from the chosen From city; an unknown From city does not hide anything', () => {
  expect(labels(suggestCities(ROUTES, { field: 'to', text: '', from: 'pune ' }))).toEqual(['Pune → Mumbai', 'Pune → Goa'])
  expect(labels(suggestCities(ROUTES, { field: 'to', text: 'go', from: 'Pune' }))).toEqual(['Pune → Goa', '12779 Goa Express']) // the city, and a train named after it
  expect(labels(suggestCities(ROUTES, { field: 'to', text: 'pan', from: 'Nowhere' }))).toEqual(['Navi Mumbai → Panvel'])
  // a train in the To box: only those from the chosen city
  expect(labels(suggestCities(ROUTES, { field: 'to', text: 'deccan', from: 'Pune' }))).toEqual(['12124 Deccan Queen'])
})

test('bus routes suggest their operators the same way', () => {
  const bus = [{ from: 'Pune', to: 'Goa', trips: 2, nextDeparture: at(3), operators: [{ name: 'Neeta Volvo', nextDeparture: at(3) }, { name: 'VRL Travels', nextDeparture: at(4) }] }]
  expect(suggestCities(bus, { field: 'from', text: 'pu' })[0].detail).toBe('Neeta Volvo, VRL Travels')
  expect(suggestCities(bus, { field: 'from', text: 'volvo' })[0]).toMatchObject({ type: 'service', icon: 'bus', label: 'Neeta Volvo', from: 'Pune', to: 'Goa' })
})

test('shows all matching routes and services for From, To, and Bus (e.g. 10+ cities)', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    from: `Delhi ${i}`,
    to: `Agra ${i}`,
    trips: 1,
    nextDeparture: at(3),
    trains: [train(`1200${i}`, `Delhi Express ${i}`, 3 + (i % 5))],
  }))
  expect(suggestCities(many, { field: 'from', text: '' })).toHaveLength(12)
  expect(suggestCities(many, { field: 'to', text: '' })).toHaveLength(12)
  expect(suggestCities(many, { field: 'to', text: 'ag' })).toHaveLength(12)
  const both = suggestCities(many, { field: 'from', text: 'delhi' }) // every city and every train matches
  expect(both.filter((o) => o.type === 'route')).toHaveLength(12)
  expect(both.filter((o) => o.type === 'service')).toHaveLength(12)
  const manyBus = Array.from({ length: 10 }, (_, i) => ({
    from: `Pune ${i}`,
    to: `Goa ${i}`,
    trips: 1,
    nextDeparture: at(3),
    operators: [{ name: `Operator ${i}`, nextDeparture: at(3) }],
  }))
  expect(suggestCities(manyBus, { field: 'from', text: 'pu' })).toHaveLength(10)
  expect(suggestCities(manyBus, { field: 'to', text: 'go' })).toHaveLength(10)
  expect(servicesLine({ trains: [] })).toBe('')
})
