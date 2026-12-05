-- CreateEnum
CREATE TYPE "PaymentPolicy" AS ENUM ('UPFRONT', 'AFTER_PARKING', 'BOTH');

-- CreateEnum
CREATE TYPE "PaymentMethodChoice" AS ENUM ('UPFRONT', 'AFTER_PARKING');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'PAID', 'FAILED', 'REFUND_PENDING', 'REFUNDED', 'PAYMENT_DUE', 'PARTIALLY_PAID');

-- CreateEnum
CREATE TYPE "PaymentProviderType" AS ENUM ('NONE', 'DEFERRED_PHASE_5_GATEWAY', 'PAY_AT_LOCATION');

-- CreateEnum
CREATE TYPE "AccessCredentialStatus" AS ENUM ('ACTIVE', 'USED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ParkingSessionStatus" AS ENUM ('ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "HoldStatus" AS ENUM ('ACTIVE', 'CONVERTED', 'RELEASED', 'EXPIRED');

-- Preserve PostGIS GiST indexes created in Phase 3 (not tracked in Prisma schema.prisma)

-- AlterTable
ALTER TABLE "parking_listings" ADD COLUMN     "accepting_bookings" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "buffer_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "free_cancellation_minutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "grace_period_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "overtime_multiplier" DECIMAL(4,2) NOT NULL DEFAULT 1.50,
ADD COLUMN     "payment_policy" "PaymentPolicy" NOT NULL DEFAULT 'AFTER_PARKING',
ALTER COLUMN "currency" SET DEFAULT 'INR';

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "booking_reference" VARCHAR(24) NOT NULL,
    "listing_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "vehicle_type" "VehicleType" NOT NULL,
    "vehicle_plate_number" VARCHAR(32) NOT NULL,
    "vehicle_make_model" VARCHAR(120),
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "status" "BookingStatus" NOT NULL,
    "payment_policy" "PaymentPolicy" NOT NULL,
    "selected_payment_mode" "PaymentMethodChoice" NOT NULL,
    "payment_status" "PaymentStatus" NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "base_amount_paise" INTEGER NOT NULL,
    "additional_charges_paise" INTEGER NOT NULL DEFAULT 0,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "total_amount_paise" INTEGER NOT NULL,
    "amount_payable_now_paise" INTEGER NOT NULL DEFAULT 0,
    "amount_payable_later_paise" INTEGER NOT NULL DEFAULT 0,
    "overtime_minutes" INTEGER NOT NULL DEFAULT 0,
    "overtime_amount_paise" INTEGER NOT NULL DEFAULT 0,
    "final_amount_paise" INTEGER,
    "pricing_snapshot_json" JSONB NOT NULL,
    "cancellation_reason" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by_user_id" UUID,
    "reschedule_count" INTEGER NOT NULL DEFAULT 0,
    "hold_expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bookings_time_range_check" CHECK ("end_time" > "start_time"),
    CONSTRAINT "bookings_duration_check" CHECK ("duration_minutes" > 0),
    CONSTRAINT "bookings_amounts_non_negative_check" CHECK ("base_amount_paise" >= 0 AND "additional_charges_paise" >= 0 AND "discount_paise" >= 0 AND "total_amount_paise" >= 0)
);

-- CreateTable
CREATE TABLE "reservation_holds" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "vehicle_type" "VehicleType" NOT NULL,
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "status" "HoldStatus" NOT NULL DEFAULT 'ACTIVE',
    "released_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reservation_holds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_idempotency_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "booking_id" UUID NOT NULL,
    "response_status" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_access_credentials" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "token_encrypted" TEXT,
    "status" "AccessCredentialStatus" NOT NULL DEFAULT 'ACTIVE',
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_until" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_access_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parking_sessions" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" "ParkingSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "checked_in_at" TIMESTAMP(3) NOT NULL,
    "checked_in_by_owner_id" UUID NOT NULL,
    "checked_out_at" TIMESTAMP(3),
    "checked_out_by_owner_id" UUID,
    "actual_duration_minutes" INTEGER,
    "grace_period_applied_minutes" INTEGER,
    "overtime_minutes" INTEGER NOT NULL DEFAULT 0,
    "overtime_amount_paise" INTEGER NOT NULL DEFAULT 0,
    "final_amount_paise" INTEGER,
    "verification_method" VARCHAR(24) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parking_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_records" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "provider" "PaymentProviderType" NOT NULL,
    "external_reference" VARCHAR(128),
    "amount_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PaymentStatus" NOT NULL,
    "failure_reason" TEXT,
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_obligations" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "estimated_amount_paise" INTEGER NOT NULL,
    "final_amount_paise" INTEGER,
    "paid_amount_paise" INTEGER NOT NULL DEFAULT 0,
    "due_amount_paise" INTEGER NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "due_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_obligations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_status_history" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "previous_status" "BookingStatus",
    "new_status" "BookingStatus" NOT NULL,
    "reason" TEXT,
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bookings_booking_reference_key" ON "bookings"("booking_reference");

-- CreateIndex
CREATE INDEX "bookings_listing_id_vehicle_type_status_start_time_end_time_idx" ON "bookings"("listing_id", "vehicle_type", "status", "start_time", "end_time");

-- CreateIndex
CREATE INDEX "bookings_customer_id_status_start_time_idx" ON "bookings"("customer_id", "status", "start_time" DESC);

-- CreateIndex
CREATE INDEX "bookings_status_hold_expires_at_idx" ON "bookings"("status", "hold_expires_at");

-- CreateIndex
CREATE INDEX "bookings_created_at_idx" ON "bookings"("created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "reservation_holds_booking_id_key" ON "reservation_holds"("booking_id");

-- CreateIndex
CREATE INDEX "reservation_holds_listing_id_vehicle_type_status_expires_at_idx" ON "reservation_holds"("listing_id", "vehicle_type", "status", "expires_at");

-- CreateIndex
CREATE INDEX "reservation_holds_status_expires_at_idx" ON "reservation_holds"("status", "expires_at");

-- CreateIndex
CREATE INDEX "booking_idempotency_records_expires_at_idx" ON "booking_idempotency_records"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "booking_idempotency_records_user_id_idempotency_key_key" ON "booking_idempotency_records"("user_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "booking_access_credentials_booking_id_key" ON "booking_access_credentials"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "booking_access_credentials_token_hash_key" ON "booking_access_credentials"("token_hash");

-- CreateIndex
CREATE INDEX "booking_access_credentials_status_valid_until_idx" ON "booking_access_credentials"("status", "valid_until");

-- CreateIndex
CREATE UNIQUE INDEX "parking_sessions_booking_id_key" ON "parking_sessions"("booking_id");

-- CreateIndex
CREATE INDEX "parking_sessions_listing_id_status_checked_in_at_idx" ON "parking_sessions"("listing_id", "status", "checked_in_at" DESC);

-- CreateIndex
CREATE INDEX "parking_sessions_customer_id_status_idx" ON "parking_sessions"("customer_id", "status");

-- CreateIndex
CREATE INDEX "payment_records_booking_id_status_idx" ON "payment_records"("booking_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_obligations_booking_id_key" ON "payment_obligations"("booking_id");

-- CreateIndex
CREATE INDEX "payment_obligations_customer_id_status_idx" ON "payment_obligations"("customer_id", "status");

-- CreateIndex
CREATE INDEX "payment_obligations_owner_id_status_idx" ON "payment_obligations"("owner_id", "status");

-- CreateIndex
CREATE INDEX "booking_status_history_booking_id_created_at_idx" ON "booking_status_history"("booking_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "booking_status_history_actor_user_id_idx" ON "booking_status_history"("actor_user_id");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_holds" ADD CONSTRAINT "reservation_holds_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_holds" ADD CONSTRAINT "reservation_holds_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_access_credentials" ADD CONSTRAINT "booking_access_credentials_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_checked_in_by_owner_id_fkey" FOREIGN KEY ("checked_in_by_owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_sessions" ADD CONSTRAINT "parking_sessions_checked_out_by_owner_id_fkey" FOREIGN KEY ("checked_out_by_owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_obligations" ADD CONSTRAINT "payment_obligations_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_status_history" ADD CONSTRAINT "booking_status_history_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_status_history" ADD CONSTRAINT "booking_status_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

