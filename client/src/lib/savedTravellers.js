// Filling the passenger form from saved travellers (api/travellers.js).

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

// The saved travellers not yet in the form (so a chip disappears once used).
export function notYetUsed(saved, rows) {
  return saved.filter((t) => !rows.some((r) => r.name && same(r.name, t.name)))
}

// Put a saved traveller in the first row that has no name yet; a full form stays as it is.
export function fillNextRow(rows, traveller) {
  const i = rows.findIndex((r) => !r.name.trim())
  if (i < 0) return rows
  return rows.map((r, j) => (j === i ? { ...r, name: traveller.name, age: String(traveller.age), gender: traveller.gender } : r))
}

export const GENDER_SHORT = { female: 'F', male: 'M', other: 'O' }
