-- 020: BUS LAYOUT. A bus has seats or sleeper berths, on one deck or two (lower + upper). With two
-- decks the labels carry the deck: L1A … (lower), U1A … (upper); one deck keeps 1A …
-- Existing trips: seater, one deck (as before).
ALTER TABLE bus_trips
  ADD COLUMN berth_type TEXT     NOT NULL DEFAULT 'seater' CHECK (berth_type IN ('seater', 'sleeper')),
  ADD COLUMN decks      SMALLINT NOT NULL DEFAULT 1 CHECK (decks IN (1, 2));
