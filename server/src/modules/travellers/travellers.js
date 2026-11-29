// Saved travellers (migration 019): a person's passengers, kept to fill the passenger form next time.
// Mounted at /api (app.js). Every query is scoped to the signed-in person: nobody sees or deletes
// anybody else's travellers (another person's id answers 404, as if it didn't exist).
//   GET    /api/travellers        mine, most recently used first
//   POST   /api/travellers        { travellers: [{ name, age, gender }, …] } (1–6): save or update by name
//   DELETE /api/travellers/:id    forget one
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../lib/errors.js';
import { rateLimit } from '../../lib/rateLimiter.js';

export const MAX_SAVED_TRAVELLERS = 20;

// the same rules as a passenger in a bus or train booking
const traveller = z.object({
  name: z.string().trim().min(2, 'At least 2 characters').max(60),
  age: z.number().int().min(1).max(120),
  gender: z.enum(['female', 'male', 'other']),
});
const saveSchema = z.object({ travellers: z.array(traveller).min(1).max(6) });
const idParams = z.object({ id: z.coerce.number().int().positive() });

const toTraveller = (row) => ({ id: Number(row.id), name: row.name, age: row.age, gender: row.gender, lastUsedAt: row.last_used_at });

export async function listTravellers(userId, db = pool) {
  const { rows } = await db.query('SELECT id, name, age, gender, last_used_at FROM saved_travellers WHERE user_id = $1 ORDER BY last_used_at DESC, id DESC', [userId]);
  return rows.map(toTraveller);
}

export async function saveTravellers(userId, travellers) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const t of travellers) {
      await client.query(
        `INSERT INTO saved_travellers (user_id, name, age, gender) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, lower(name)) DO UPDATE SET name = EXCLUDED.name, age = EXCLUDED.age, gender = EXCLUDED.gender, last_used_at = now()`,
        [userId, t.name, t.age, t.gender],
      );
    }
    // keep the most recently used MAX_SAVED_TRAVELLERS
    await client.query(
      `DELETE FROM saved_travellers WHERE user_id = $1 AND id NOT IN (
         SELECT id FROM saved_travellers WHERE user_id = $1 ORDER BY last_used_at DESC, id DESC LIMIT $2)`,
      [userId, MAX_SAVED_TRAVELLERS],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return listTravellers(userId);
}

export async function forgetTraveller(userId, id) {
  const { rowCount } = await pool.query('DELETE FROM saved_travellers WHERE id = $1 AND user_id = $2', [id, userId]);
  if (rowCount === 0) throw new AppError(404, 'TRAVELLER_NOT_FOUND', 'No such saved traveller');
}

const savePerUser = rateLimit({ name: 'travellers-save-user', limit: 30, windowSeconds: 3600, key: (req) => `user:${req.user.id}` });

export const travellersRouter = Router();
travellersRouter.get('/travellers', authenticate, async (req, res) => {
  res.json({ travellers: await listTravellers(req.user.id) });
});
travellersRouter.post('/travellers', authenticate, savePerUser, validate({ body: saveSchema }), async (req, res) => {
  res.status(201).json({ travellers: await saveTravellers(req.user.id, req.validated.body.travellers) });
});
travellersRouter.delete('/travellers/:id', authenticate, validate({ params: idParams }), async (req, res) => {
  await forgetTraveller(req.user.id, req.validated.params.id);
  res.status(204).end();
});
