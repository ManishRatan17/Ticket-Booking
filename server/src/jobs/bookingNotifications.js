import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { enabled } from '../lib/bookingOutbox.js';
import { normalizePhone } from '../lib/contactPhone.js';
import { deliverMail } from '../lib/mailer.js';
import { ticketReceipt, ticketPdf } from '../lib/ticketReceipt.js';

export async function sendSms(phone, message, request = fetch) {
  const { apiKey, deviceId } = env.bookingNotifications;
  const recipient = normalizePhone(phone);
  if (!apiKey || !recipient) return ['failed', !apiKey ? 'missing TextBee key' : 'invalid phone'];
  let response;
  try {
    response = await request('https://api.textbee.dev/api/v1/gateway/send-sms', {
      method: 'POST', signal: AbortSignal.timeout(10000), redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify({ recipients: [recipient], message, deviceId }),
    });
  } catch {
    // A timeout can mean the phone already received the command. Never blindly resend it.
    return ['unknown', 'TextBee request outcome unknown'];
  }
  if (response.ok) return ['accepted'];
  const status = response.status === 429 ? 'pending' : response.status >= 500 ? 'unknown' : 'failed';
  return [status, 'TextBee HTTP ' + response.status];
}

async function deliver(row, sms) {
  const receipt = await ticketReceipt(row.kind, row.booking_id);
  if (!receipt || !enabled(row.channel)) return ['skipped'];
  if (row.channel === 'sms') return sms(receipt.phone, receipt.sms);
  if (!receipt.mail.to) return ['failed', 'missing ticket recipient'];
  if (!env.mail.resendApiKey) return ['failed', 'missing Resend key'];
  const filename = row.kind + '-' + row.booking_id + '.pdf';
  await deliverMail({
    ...receipt.mail,
    attachments: [{ filename, content: await ticketPdf(receipt) }],
    idempotencyKey: 'confirmation-' + row.kind + '-' + row.booking_id,
  });
  return ['accepted'];
}

// Claim work for one minute without holding database locks during network calls.
// An abandoned SMS might already have gone out. Resend supports idempotent retries.
export async function processNotifications({ sms = sendSms } = {}) {
  const { rows } = await pool.query(
    `WITH due AS (
       SELECT id FROM booking_notifications
       WHERE status IN ('pending','processing') AND next_attempt_at <= now()
       ORDER BY next_attempt_at LIMIT 8 FOR UPDATE SKIP LOCKED
     )
     UPDATE booking_notifications n SET
       status = CASE WHEN status = 'processing' AND channel = 'sms' THEN 'unknown'
                     WHEN created_at < now() - interval '12 hours' OR attempts >= 5 THEN 'failed'
                     ELSE 'processing' END,
       attempts = attempts + 1, next_attempt_at = now() + interval '1 minute'
     FROM due WHERE n.id = due.id RETURNING n.*`,
  );
  await Promise.all(rows.filter(r => r.status === 'processing').map(async row => {
    let status, error;
    try {
      [status, error] = enabled(row.channel) ? await deliver(row, sms) : ['skipped'];
    } catch {
      status = 'pending';
      error = 'Booking notification error';
    }
    if (status === 'pending' && row.attempts >= 5) status = 'failed';
    await pool.query(
      `UPDATE booking_notifications SET status = $2, last_error = $3,
         accepted_at = CASE WHEN $2 = 'accepted' THEN now() END,
         next_attempt_at = now() + interval '30 seconds' * power(2, attempts - 1)
       WHERE id = $1 AND status = 'processing' AND attempts = $4`,
      [row.id, status, error, row.attempts],
    );
  }));
  return { processed: rows.length };
}
