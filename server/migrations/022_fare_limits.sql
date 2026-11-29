-- 022: THE HIGHEST FARE PER TICKET, in the database too. The API already refuses a bigger fare
-- (server/src/lib/fareLimits.js); these rules stop one being stored any other way (a script, a
-- hand-written UPDATE). Keep the numbers equal to FARE_LIMITS_PAISE: fare-limits.test.js compares them.
-- Whole paise: ₹1 = 100 paise. Flights (₹50,000) and movies (₹10,000) have no tables yet.
ALTER TABLE events ADD CONSTRAINT events_price_paise_max CHECK (price_paise <= 10000000);                     -- ₹1,00,000
ALTER TABLE bus_trips ADD CONSTRAINT bus_trips_fare_paise_max CHECK (fare_paise <= 1000000);                 -- ₹10,000
ALTER TABLE train_trip_classes ADD CONSTRAINT train_trip_classes_fare_paise_max CHECK (fare_paise <= 1000000); -- ₹10,000
