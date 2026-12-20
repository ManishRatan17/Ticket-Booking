# Bus and train confirmations

Each new booking starts with a blank ticket recipient email. Enter the traveller’s address and review it before payment. This address is stored on the booking and used for the ticket PDF. Account ownership, payment contact and refund emails stay with the purchaser. Both forms also require one Indian mobile number, including when delivery is disabled. Enter ten digits starting with 6–9, optionally preceded by +91. The API stores +91 followed by ten digits. The passenger must be authorised to use the number. The application does not verify ownership by OTP.

## Setup

Run `npm ci` on a fresh checkout and `npm run migrate` before starting the API and worker. Set these values in the ignored `server/.env` or in both deployment environments.

```dotenv
BOOKING_NOTIFICATIONS_ENABLED=false
BOOKING_EMAIL_ENABLED=true
BOOKING_SMS_ENABLED=true
RESEND_API_KEY=
MAIL_FROM=TicketBooking <tickets@example.com>
TEXTBEE_API_KEY=
TEXTBEE_DEVICE_ID=
```

- Keep the existing Resend key if configured. Replace the example sender with an address on a [verified domain](https://resend.com/domains). The default onboarding sender works only with your own Resend account address.
- Pair an Android phone with [TextBee](https://github.com/vernu/textbee), grant SMS permission, and keep the app online with an active SIM. Use its API key. The optional device ID selects a specific phone. Check SIM charges, sending rules and recipient consent before enabling SMS.
- Only the literal value `true` enables the master switch. Start with one channel and a controlled recipient. Restart both processes after changing settings. From the repository root, `npm run dev` runs the client, API and worker. Use `npm run worker` if the API and client are already running. Check the worker field of `/api/health`.
- The switch covers bus and train booking confirmations only. Account emails, event orders, cancellations and refunds retain their existing behaviour.

## Delivery

A paid or free confirmation writes one PostgreSQL row per enabled channel in the booking transaction. Disabled bookings generate no backlog. A BullMQ job checks every five seconds. The worker skips disabled channels and cancelled bookings. Switching off cannot retract messages already submitted to a provider. Restart the worker with delivery off to let it skip outstanding rows before re-enabling.

The email includes a PDF ticket. SMS includes a booking reference and trip details. The confirmation screen masks configured recipients and does not promise delivery. Inspect recent requests without exposing contact details using

```sql
SELECT kind, booking_id, channel, status, attempts, last_error, accepted_at
FROM booking_notifications ORDER BY id DESC LIMIT 30;
```

`accepted` means the provider accepted the request. Check provider dashboards for final delivery. Retries use exponential delays and stop after five attempts or twelve hours. Resend receives an idempotency key. TextBee rate limits are retried. An ambiguous SMS result is marked `unknown` to avoid duplicate messages. Review the gateway history before manually following up. Missing credentials fail only the affected channel.

Run `npm test` with the local test database and Redis. Booking tests use simulated providers.
