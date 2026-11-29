// Listing bus and train trips (GET /api/{bus|train}/trips): every filter is optional, so the Trains and
// Buses pages can show what's coming up before anyone searches.
//   no date   → the next UPCOMING_DAYS days        a date → that travel day (in India)
//   no from / no to → any place                    always: not departed, not cancelled, soonest first
// At most MAX_TRIPS_LISTED trips; `more: true` says there were more (search to narrow it down).
export const UPCOMING_DAYS = 30;
export const MAX_TRIPS_LISTED = 50;

// An empty box ("?from=") means no filter, not a 2-letter error.
export const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

// The WHERE part both searches share (table alias t). Parameters: $1 from, $2 to, $3 date (each may be
// NULL = any), $4 the time zone of the travel date.
export const TRIP_FILTERS_SQL = `($1::text IS NULL OR lower(t.origin) = lower($1::text))
        AND ($2::text IS NULL OR lower(t.destination) = lower($2::text))
        AND (CASE WHEN $3::date IS NULL THEN t.departs_at < now() + make_interval(days => ${UPCOMING_DAYS})
                  ELSE t.departs_at >= ($3::date)::timestamp AT TIME ZONE $4::text
                   AND t.departs_at < ($3::date + 1)::timestamp AT TIME ZONE $4::text END)
        AND t.departs_at > now() AND t.cancelled_at IS NULL`;

// The repositories fetch ONE extra row: that's how we know whether there are more.
export const FETCH_LIMIT = MAX_TRIPS_LISTED + 1;
export function toPage(rows) {
  return { trips: rows.slice(0, MAX_TRIPS_LISTED), more: rows.length > MAX_TRIPS_LISTED };
}
