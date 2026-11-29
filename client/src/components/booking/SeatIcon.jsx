// The drawing inside a bus seat-map button. A sleeper berth is a bed: empty when free, a person asleep
// under a blanket with a floating "zzz" when booked. A woman (long hair) and a man (short hair) differ in
// shape as well as colour, never only by colour; the button's label says it in words too. A seat on a
// seater bus: an empty seat, or a seated person. Only the gender is ever known (never who).
const ZZZ = (
  <g className="zzz">
    <text x="29" y="13">z</text>
    <text x="33" y="8">z</text>
    <text x="36" y="4">z</text>
  </g>
)

function Sleeper({ occupant }) {
  return (
    <>
      {occupant === 'female' && <path className="sleeper__hair" d="M12.5 18c0-6 3.5-9.5 7.5-9.5s7.5 3.5 7.5 9.5v6c-2-1-3-3-3-5h-9c0 2-1 4-3 5z" />}
      <circle className="sleeper__head" cx="20" cy="17" r="5.5" />
      {occupant === 'male' && <path className="sleeper__hair" d="M14.5 15.5c0-3.5 2.5-5.5 5.5-5.5s5.5 2 5.5 5.5c-1.5-1.5-3.5-2-5.5-2s-4 .5-5.5 2z" />}
      <path className="sleeper__blanket" d="M8 27c0-2 2-3.5 4-3.5h16c2 0 4 1.5 4 3.5v33c0 2.5-2 4-4 4H12c-2 0-4-1.5-4-4z" />
      <path className="sleeper__fold" d="M8.5 32h23" />
      {ZZZ}
    </>
  )
}

function Seated({ occupant }) {
  return (
    <>
      {occupant === 'female' && <path className="sleeper__hair" d="M13 17c0-5.5 3-8.5 7-8.5s7 3 7 8.5v5c-1.5-1-2.5-2.5-2.5-4h-9c0 1.5-1 3-2.5 4z" />}
      <circle className="sleeper__head" cx="20" cy="15" r="5" />
      {occupant === 'male' && <path className="sleeper__hair" d="M15 14c0-3 2-5 5-5s5 2 5 5c-1.5-1.3-3-1.8-5-1.8s-3.5.5-5 1.8z" />}
      <path className="sleeper__blanket" d="M9 34c0-6 5-10 11-10s11 4 11 10z" />
    </>
  )
}

export function SeatIcon({ berth, taken, occupant }) {
  const who = taken && occupant ? ` seat-icon--${occupant}` : ''
  if (berth) {
    return (
      <svg className={`seat-icon seat-icon--berth${taken ? ' seat-icon--taken' : ''}${who}`} viewBox="0 0 40 72" aria-hidden="true" focusable="false">
        <rect className="bed__frame" x="4" y="6" width="32" height="62" rx="8" />
        <rect className="bed__pillow" x="9" y="10" width="22" height="11" rx="5" />
        {taken && occupant && <Sleeper occupant={occupant} />}
      </svg>
    )
  }
  if (!taken || !occupant) return null // a free (or only held) seat shows its label
  return (
    <svg className={`seat-icon seat-icon--seat seat-icon--taken${who}`} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <Seated occupant={occupant} />
    </svg>
  )
}
