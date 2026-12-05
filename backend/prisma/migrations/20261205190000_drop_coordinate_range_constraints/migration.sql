-- Drop latitude/longitude/entrance coordinate range CHECK constraints on parking_listings
ALTER TABLE "parking_listings"
  DROP CONSTRAINT IF EXISTS "parking_listings_latitude_check",
  DROP CONSTRAINT IF EXISTS "parking_listings_longitude_check",
  DROP CONSTRAINT IF EXISTS "parking_listings_entrance_latitude_check",
  DROP CONSTRAINT IF EXISTS "parking_listings_entrance_longitude_check",
  ALTER COLUMN "latitude" TYPE DECIMAL(12, 6),
  ALTER COLUMN "longitude" TYPE DECIMAL(12, 6),
  ALTER COLUMN "entrance_latitude" TYPE DECIMAL(12, 6),
  ALTER COLUMN "entrance_longitude" TYPE DECIMAL(12, 6);
