-- New holds have no recipient until passenger details are submitted.
-- Keep the original delivery address for bookings confirmed before this migration.
ALTER TABLE bus_bookings ADD COLUMN contact_email TEXT;
ALTER TABLE train_bookings ADD COLUMN contact_email TEXT;

UPDATE bus_bookings b SET contact_email = u.email FROM users u
WHERE u.id = b.user_id AND b.status = 'confirmed';
UPDATE train_bookings b SET contact_email = u.email FROM users u
WHERE u.id = b.user_id AND b.status = 'confirmed';
