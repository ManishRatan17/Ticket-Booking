// Filling the passenger form from saved travellers.
import { test, expect } from 'vitest'
import { fillNextRow, notYetUsed } from './savedTravellers.js'

const empty = () => ({ name: '', age: '', gender: '' })
const ann = { id: 1, name: 'Ann Sharma', age: 30, gender: 'female' }
const ravi = { id: 2, name: 'Ravi Sharma', age: 33, gender: 'male' }

test('a saved traveller fills the first row without a name; the others stay as they are', () => {
  const rows = [{ name: 'Meera', age: '8', gender: 'female' }, empty(), empty()]
  expect(fillNextRow(rows, ann)).toEqual([rows[0], { name: 'Ann Sharma', age: '30', gender: 'female' }, empty()])
})

test('a full form is not changed', () => {
  const rows = [{ name: 'Meera', age: '8', gender: 'female' }]
  expect(fillNextRow(rows, ann)).toBe(rows)
})

test('travellers already in the form (any letter case) are no longer offered', () => {
  expect(notYetUsed([ann, ravi], [{ name: 'ann sharma ', age: '30', gender: 'female' }, empty()])).toEqual([ravi])
  expect(notYetUsed([ann, ravi], [empty()])).toEqual([ann, ravi])
})
