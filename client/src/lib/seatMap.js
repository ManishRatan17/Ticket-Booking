// The bus seat map's words: what a seat-map button says about its place (also its title).
export function seatDescription({ berth, label, taken, chosen, occupant }) {
  const what = `${berth ? 'Berth' : 'Seat'} ${label}`
  if (chosen) return `${what}, chosen`
  if (!taken) return `${what}, free`
  if (occupant === 'female') return `${what}, booked by a woman`
  if (occupant === 'male') return `${what}, booked by a man`
  if (occupant === 'other') return `${what}, booked`
  return `${what}, taken`
}
