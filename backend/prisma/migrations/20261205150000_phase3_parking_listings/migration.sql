-- Phase 3: Parking Listings, PostGIS Spatial Discovery, Media, Pricing & Admin Moderation

-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "ParkingCategory" AS ENUM (
    'COVERED_GARAGE',
    'OPEN_LOT',
    'BASEMENT',
    'VALET_HUB',
    'EV_HUB',
    'MULTI_LEVEL',
    'RESIDENTIAL_DRIVEWAY',
    'COMMERCIAL_PLAZA'
);

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('TWO_WHEELER', 'HATCHBACK', 'SEDAN', 'SUV', 'EV', 'COMMERCIAL');

-- CreateTable
CREATE TABLE "parking_listings" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "slug" VARCHAR(220) NOT NULL,
    "description" TEXT NOT NULL,
    "category" "ParkingCategory" NOT NULL,
    "address_line1" VARCHAR(240) NOT NULL,
    "address_line2" VARCHAR(240),
    "landmark" VARCHAR(180),
    "city" VARCHAR(120) NOT NULL,
    "state" VARCHAR(120) NOT NULL,
    "country" VARCHAR(100) NOT NULL,
    "postal_code" VARCHAR(24) NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "entrance_latitude" DECIMAL(9,6),
    "entrance_longitude" DECIMAL(9,6),
    "entrance_instructions" TEXT,
    "location" geography(Point, 4326),
    "entrance_location" geography(Point, 4326),
    "contact_name" VARCHAR(120),
    "contact_phone" VARCHAR(32),
    "contact_email" VARCHAR(320),
    "rules" TEXT,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" "ListingStatus" NOT NULL DEFAULT 'DRAFT',
    "rejection_reason" TEXT,
    "submitted_at" TIMESTAMP(3),
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parking_listings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "parking_listings_latitude_check" CHECK ("latitude" >= -90 AND "latitude" <= 90),
    CONSTRAINT "parking_listings_longitude_check" CHECK ("longitude" >= -180 AND "longitude" <= 180),
    CONSTRAINT "parking_listings_entrance_latitude_check" CHECK ("entrance_latitude" IS NULL OR ("entrance_latitude" >= -90 AND "entrance_latitude" <= 90)),
    CONSTRAINT "parking_listings_entrance_longitude_check" CHECK ("entrance_longitude" IS NULL OR ("entrance_longitude" >= -180 AND "entrance_longitude" <= 180))
);

-- CreateTable
CREATE TABLE "parking_capacities" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "vehicle_type" "VehicleType" NOT NULL,
    "total_capacity" INTEGER NOT NULL,
    "max_height_cm" INTEGER,
    "notes" VARCHAR(240),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parking_capacities_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "parking_capacities_total_capacity_check" CHECK ("total_capacity" > 0)
);

-- CreateTable
CREATE TABLE "parking_images" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "public_url" VARCHAR(1024) NOT NULL,
    "mime_type" VARCHAR(64) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "alt_text" VARCHAR(240),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parking_images_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "parking_images_file_size_check" CHECK ("file_size_bytes" > 0)
);

-- CreateTable
CREATE TABLE "parking_amenities" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(280),
    "category" VARCHAR(64) NOT NULL,
    "icon_key" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parking_amenities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_amenities" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "amenity_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_amenities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parking_operating_hours" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "is_closed" BOOLEAN NOT NULL DEFAULT false,
    "is_24_hours" BOOLEAN NOT NULL DEFAULT false,
    "open_time" VARCHAR(5),
    "close_time" VARCHAR(5),
    "is_overnight" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "parking_operating_hours_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "parking_operating_hours_day_of_week_check" CHECK ("day_of_week" >= 0 AND "day_of_week" <= 6)
);

-- CreateTable
CREATE TABLE "parking_pricing" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "vehicle_type" "VehicleType",
    "hourly_rate" DECIMAL(10,2) NOT NULL,
    "daily_rate" DECIMAL(10,2),
    "overnight_rate" DECIMAL(10,2),
    "min_duration_minutes" INTEGER NOT NULL DEFAULT 60,
    "additional_charges" DECIMAL(10,2),
    "additional_charges_note" VARCHAR(240),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parking_pricing_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "parking_pricing_hourly_rate_check" CHECK ("hourly_rate" >= 0),
    CONSTRAINT "parking_pricing_daily_rate_check" CHECK ("daily_rate" IS NULL OR "daily_rate" >= 0),
    CONSTRAINT "parking_pricing_overnight_rate_check" CHECK ("overnight_rate" IS NULL OR "overnight_rate" >= 0),
    CONSTRAINT "parking_pricing_additional_charges_check" CHECK ("additional_charges" IS NULL OR "additional_charges" >= 0),
    CONSTRAINT "parking_pricing_min_duration_check" CHECK ("min_duration_minutes" > 0)
);

-- CreateTable
CREATE TABLE "listing_approval_history" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "previous_status" "ListingStatus" NOT NULL,
    "new_status" "ListingStatus" NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_approval_history_pkey" PRIMARY KEY ("id")
);

-- Standard Indexes
CREATE UNIQUE INDEX "parking_listings_slug_key" ON "parking_listings"("slug");
CREATE INDEX "parking_listings_owner_id_status_idx" ON "parking_listings"("owner_id", "status");
CREATE INDEX "parking_listings_status_city_idx" ON "parking_listings"("status", "city");
CREATE INDEX "parking_listings_status_category_idx" ON "parking_listings"("status", "category");
CREATE INDEX "parking_listings_status_published_at_idx" ON "parking_listings"("status", "published_at" DESC);

-- PostGIS GiST Spatial Indexes
CREATE INDEX "parking_listings_location_gist_idx" ON "parking_listings" USING GIST ("location");
CREATE INDEX "parking_listings_entrance_location_gist_idx" ON "parking_listings" USING GIST ("entrance_location");

-- Child Table Indexes
CREATE INDEX "parking_capacities_vehicle_type_idx" ON "parking_capacities"("vehicle_type");
CREATE UNIQUE INDEX "parking_capacities_listing_id_vehicle_type_key" ON "parking_capacities"("listing_id", "vehicle_type");

CREATE UNIQUE INDEX "parking_images_storage_key_key" ON "parking_images"("storage_key");
CREATE INDEX "parking_images_listing_id_sort_order_idx" ON "parking_images"("listing_id", "sort_order");
CREATE INDEX "parking_images_listing_id_is_primary_idx" ON "parking_images"("listing_id", "is_primary");

CREATE UNIQUE INDEX "parking_amenities_code_key" ON "parking_amenities"("code");
CREATE INDEX "parking_amenities_category_idx" ON "parking_amenities"("category");

CREATE INDEX "listing_amenities_amenity_id_idx" ON "listing_amenities"("amenity_id");
CREATE UNIQUE INDEX "listing_amenities_listing_id_amenity_id_key" ON "listing_amenities"("listing_id", "amenity_id");

CREATE UNIQUE INDEX "parking_operating_hours_listing_id_day_of_week_key" ON "parking_operating_hours"("listing_id", "day_of_week");

CREATE INDEX "parking_pricing_listing_id_vehicle_type_idx" ON "parking_pricing"("listing_id", "vehicle_type");
CREATE INDEX "parking_pricing_hourly_rate_idx" ON "parking_pricing"("hourly_rate");
CREATE UNIQUE INDEX "parking_pricing_default_unique_idx" ON "parking_pricing"("listing_id") WHERE "vehicle_type" IS NULL;
CREATE UNIQUE INDEX "parking_pricing_vehicle_unique_idx" ON "parking_pricing"("listing_id", "vehicle_type") WHERE "vehicle_type" IS NOT NULL;

CREATE INDEX "listing_approval_history_listing_id_created_at_idx" ON "listing_approval_history"("listing_id", "created_at" DESC);
CREATE INDEX "listing_approval_history_actor_user_id_idx" ON "listing_approval_history"("actor_user_id");

-- AddForeignKey
ALTER TABLE "parking_listings" ADD CONSTRAINT "parking_listings_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "parking_capacities" ADD CONSTRAINT "parking_capacities_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "parking_images" ADD CONSTRAINT "parking_images_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_amenities" ADD CONSTRAINT "listing_amenities_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_amenities" ADD CONSTRAINT "listing_amenities_amenity_id_fkey" FOREIGN KEY ("amenity_id") REFERENCES "parking_amenities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "parking_operating_hours" ADD CONSTRAINT "parking_operating_hours_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "parking_pricing" ADD CONSTRAINT "parking_pricing_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_approval_history" ADD CONSTRAINT "listing_approval_history_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_approval_history" ADD CONSTRAINT "listing_approval_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
