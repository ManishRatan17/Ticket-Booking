-- 019: SAVED TRAVELLERS. After a booking, a person may keep its passengers (name, age, gender) to fill
-- the passenger form next time. Private to that account; at most 20 kept (the least recently used go).
CREATE TABLE saved_travellers (
  id           BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  age          INTEGER     NOT NULL CHECK (age BETWEEN 1 AND 120),
  gender       TEXT        NOT NULL CHECK (gender IN ('female', 'male', 'other')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- one entry per name and person: saving "Ann Sharma" again updates her age and gender (any letter case)
CREATE UNIQUE INDEX saved_travellers_name_idx ON saved_travellers (user_id, lower(name));
CREATE INDEX saved_travellers_recent_idx ON saved_travellers (user_id, last_used_at DESC);
