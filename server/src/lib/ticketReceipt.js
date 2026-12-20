import { pool } from '../config/db.js';
import { formatRupees } from './money.js';

export async function ticketReceipt(kind, id) {
  const bus = kind === 'bus';
  const label = bus ? 'Bus' : 'Train';
  const seats = bus ? 'bus_booking_seats' : 'train_booking_berths';
  const seat = bus ? 'seat_label' : 'berth_label';
  const { rows: [r] } = await pool.query(
    `SELECT b.contact_email AS email, b.contact_phone, b.amount_paise, b.confirmed_at,
            t.origin, t.destination, t.departs_at,
            ${bus ? 't.operator, t.bus_number' : 'b.pnr, b.class_code, t.train_name, t.train_number'},
            string_agg(s.${seat}, ', ' ORDER BY s.${seat}) AS seats,
            string_agg(s.passenger_name, ', ' ORDER BY s.${seat}) AS passengers
       FROM ${bus ? 'bus' : 'train'}_bookings b
       JOIN ${bus ? 'bus' : 'train'}_trips t ON t.id = b.trip_id
       JOIN ${seats} s ON s.booking_id = b.id
      WHERE b.id = $1 AND b.status = 'confirmed' AND t.cancelled_at IS NULL
      GROUP BY b.id, t.id`, [id],
  );
  if (!r) return null;
  const departure = new Date(r.departs_at).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
  }) + ' IST';
  const route = r.origin + ' to ' + r.destination;
  const reference = bus ? 'Bus booking ' + id : 'Train PNR ' + r.pnr;
  const details = bus ? r.operator + ', bus ' + r.bus_number
    : r.train_number + ' ' + r.train_name + ', class ' + r.class_code + ', PNR ' + r.pnr;
  const text = [
    label + ' booking confirmed', 'Booking: ' + id, route, 'Departure: ' + departure, details,
    (bus ? 'Seats: ' : 'Berths: ') + r.seats, 'Passengers: ' + r.passengers,
    'Total: ' + formatRupees(r.amount_paise),
  ].join('\n');
  const sms = reference + ' confirmed. ' + route + ', ' + departure + '. ' +
    (bus ? 'Seats: ' : 'Berths: ') + r.seats + '.';
  return {
    phone: r.contact_phone, confirmedAt: r.confirmed_at,
    sms: sms.length <= 160 ? sms : reference + ' confirmed. ' + departure + '. See My Bookings for details.',
    mail: { to: r.email, subject: bus ? 'Bus booked: ' + route : 'Train booked: PNR ' + r.pnr, text },
  };
}

export async function ticketPdf(receipt) {
  // Stable creation time keeps the Resend request identical on retries.
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({ size: 'A5', margin: 34, info: { CreationDate: new Date(receipt.confirmedAt) } });
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks).toString('base64')));
    doc.on('error', reject);
  });
  const [title, ...lines] = receipt.mail.text.replaceAll('₹', 'INR ').split('\n');
  doc.fillColor('#126458').fontSize(20).text(title).moveDown();
  doc.fillColor('#172c43').fontSize(12).text(lines.join('\n'), { lineGap: 8 });
  doc.end();
  return finished;
}
