// Admin → Overview: the console's front page. One query, real counts only:
//   sales        open (started, not cancelled) and coming up
//   trips        upcoming bus trips and trains (not departed, not cancelled)
//   today        bookings confirmed today (a day in India): event orders paid, bus and train bookings
//   to do        refunds waiting, support requests open, bot-strike restrictions nobody has looked at yet
import { pool } from '../../config/db.js';

// midnight today in India, as a timestamptz (the server may run in any time zone)
const INDIA_MIDNIGHT = "(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')";

export async function getOverview(db = pool) {
  const { rows } = await db.query(`
    SELECT
      (SELECT count(*) FROM events WHERE cancelled_at IS NULL AND sale_starts_at <= now())::int AS sales_open,
      (SELECT count(*) FROM events WHERE cancelled_at IS NULL AND sale_starts_at > now())::int AS sales_upcoming,
      (SELECT count(*) FROM bus_trips WHERE cancelled_at IS NULL AND departs_at > now())::int AS bus_upcoming,
      (SELECT count(*) FROM train_trips WHERE cancelled_at IS NULL AND departs_at > now())::int AS train_upcoming,
      (SELECT count(*) FROM orders WHERE status = 'paid' AND paid_at >= ${INDIA_MIDNIGHT})::int AS orders_today,
      (SELECT count(*) FROM bus_bookings WHERE status = 'confirmed' AND confirmed_at >= ${INDIA_MIDNIGHT})::int AS bus_today,
      (SELECT count(*) FROM train_bookings WHERE status = 'confirmed' AND confirmed_at >= ${INDIA_MIDNIGHT})::int AS train_today,
      (SELECT count(*) FROM refunds WHERE status = 'pending')::int AS refunds_pending,
      (SELECT count(*) FROM support_requests WHERE status = 'open')::int AS support_open,
      (SELECT count(*) FROM account_restrictions WHERE acknowledged_at IS NULL)::int AS restrictions_new
  `);
  const r = rows[0];
  return {
    sales: { open: r.sales_open, upcoming: r.sales_upcoming },
    trips: { bus: r.bus_upcoming, train: r.train_upcoming },
    today: { orders: r.orders_today, bus: r.bus_today, train: r.train_today, total: r.orders_today + r.bus_today + r.train_today },
    toDo: { refunds: r.refunds_pending, support: r.support_open, restrictions: r.restrictions_new },
  };
}
