import { z } from 'zod';

export function normalizePhone(input) {
  const digits = input?.trim().replace(/[ -]/g, '').replace(/^\+91/, '');
  return /^[6-9]\d{9}$/.test(digits) ? '+91' + digits : null;
}

export const contactPhone = z.string().max(32).transform(normalizePhone).pipe(z.string('Enter a valid Indian mobile number'));
