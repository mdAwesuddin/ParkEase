-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('UPFRONT_BOOKING', 'POST_PARKING_OBLIGATION', 'OVERTIME_BALANCE');

-- CreateEnum
CREATE TYPE "PaymentAttemptStatus" AS ENUM ('CREATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'CANCELLED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'REQUIRES_REVIEW');

-- CreateEnum
CREATE TYPE "WebhookProcessingStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'PROCESSED', 'FAILED', 'DEAD_LETTER', 'IGNORED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "RefundReasonCategory" AS ENUM ('CUSTOMER_CANCELLATION', 'OWNER_CANCELLATION', 'UNFULFILLABLE_EXPIRED_HOLD', 'OVERPAYMENT_ADJUSTMENT', 'ADMIN_REFUND');

-- CreateEnum
CREATE TYPE "CommissionType" AS ENUM ('PERCENTAGE', 'FIXED');

-- CreateEnum
CREATE TYPE "CommissionBasis" AS ENUM ('GROSS_BOOKING', 'BASE_AMOUNT');

-- CreateEnum
CREATE TYPE "LinkedAccountStatus" AS ENUM ('NOT_STARTED', 'PENDING_VERIFICATION', 'ACTIVE', 'NEEDS_CLARIFICATION', 'SUSPENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "OwnerTransferStatus" AS ENUM ('NOT_INITIATED', 'PENDING_HOLD', 'CREATED', 'PROCESSED', 'FAILED', 'REVERSED', 'REVERSAL_PENDING', 'REVERSAL_FAILED');

-- CreateEnum
CREATE TYPE "OwnerSettlementStatus" AS ENUM ('NOT_CONFIGURED', 'PENDING', 'ON_HOLD', 'SETTLED', 'FAILED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ReconciliationStatus" AS ENUM ('MATCHED', 'RESOLVED', 'EXCEPTION', 'RETRY_PENDING', 'FAILED');

-- AlterTable
ALTER TABLE "payment_records" ADD COLUMN     "attempt_status" "PaymentAttemptStatus" NOT NULL DEFAULT 'CREATED',
ADD COLUMN     "authorized_at" TIMESTAMP(3),
ADD COLUMN     "captured_at" TIMESTAMP(3),
ADD COLUMN     "customer_id" UUID,
ADD COLUMN     "failed_at" TIMESTAMP(3),
ADD COLUMN     "gateway_fee_paise" INTEGER,
ADD COLUMN     "gateway_tax_paise" INTEGER,
ADD COLUMN     "last_reconciled_at" TIMESTAMP(3),
ADD COLUMN     "payment_method" VARCHAR(40),
ADD COLUMN     "payment_method_detail" VARCHAR(80),
ADD COLUMN     "payment_obligation_id" UUID,
ADD COLUMN     "provider_status" VARCHAR(40),
ADD COLUMN     "purpose" "PaymentPurpose" NOT NULL DEFAULT 'UPFRONT_BOOKING',
ADD COLUMN     "razorpay_order_id" VARCHAR(64),
ADD COLUMN     "razorpay_payment_id" VARCHAR(64),
ADD COLUMN     "razorpay_signature_verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "receipt_reference" VARCHAR(48),
ADD COLUMN     "refunded_amount_paise" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "provider" "PaymentProviderType" NOT NULL DEFAULT 'RAZORPAY',
    "event_id" VARCHAR(128) NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "razorpay_order_id" VARCHAR(64),
    "razorpay_payment_id" VARCHAR(64),
    "razorpay_refund_id" VARCHAR(64),
    "razorpay_transfer_id" VARCHAR(64),
    "signature_verified" BOOLEAN NOT NULL DEFAULT false,
    "payload_hash" VARCHAR(64) NOT NULL,
    "payload_sanitized_json" JSONB NOT NULL,
    "status" "WebhookProcessingStatus" NOT NULL DEFAULT 'RECEIVED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "next_retry_at" TIMESTAMP(3),
    "last_error" TEXT,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),
    "dead_lettered_at" TIMESTAMP(3),

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_refunds" (
    "id" UUID NOT NULL,
    "internal_refund_reference" VARCHAR(36) NOT NULL,
    "payment_record_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "initiated_by_user_id" UUID,
    "initiator_role" VARCHAR(24) NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "reason_category" "RefundReasonCategory" NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "razorpay_refund_id" VARCHAR(64),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "provider_status" VARCHAR(40),
    "speed_requested" VARCHAR(24),
    "speed_processed" VARCHAR(24),
    "transfer_reversal_required" BOOLEAN NOT NULL DEFAULT false,
    "transfer_reversal_status" VARCHAR(40),
    "failure_reason" TEXT,
    "processed_at" TIMESTAMP(3),
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_commission_configs" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "commission_type" "CommissionType" NOT NULL,
    "commission_basis" "CommissionBasis" NOT NULL DEFAULT 'GROSS_BOOKING',
    "percentage_bps" INTEGER,
    "fixed_amount_paise" INTEGER,
    "effective_from" TIMESTAMP(3) NOT NULL,
    "effective_until" TIMESTAMP(3),
    "applies_to_policy" "PaymentPolicy",
    "configured_by_admin_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_commission_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_linked_accounts" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "provider" "PaymentProviderType" NOT NULL DEFAULT 'RAZORPAY',
    "razorpay_account_id" VARCHAR(64),
    "status" "LinkedAccountStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "legal_business_name" VARCHAR(180),
    "business_type" VARCHAR(64),
    "contact_email" VARCHAR(320),
    "tnc_accepted" BOOLEAN NOT NULL DEFAULT false,
    "route_enabled_snapshot" BOOLEAN NOT NULL DEFAULT false,
    "last_synced_at" TIMESTAMP(3),
    "status_reason" TEXT,
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_linked_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_earnings_ledger" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "payment_record_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "gross_amount_paise" INTEGER NOT NULL,
    "commission_config_id" UUID,
    "commission_amount_paise" INTEGER NOT NULL DEFAULT 0,
    "commission_label" VARCHAR(120),
    "gateway_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "gateway_tax_paise" INTEGER NOT NULL DEFAULT 0,
    "refund_deduction_paise" INTEGER NOT NULL DEFAULT 0,
    "net_earnings_paise" INTEGER NOT NULL,
    "transfer_status" "OwnerTransferStatus" NOT NULL DEFAULT 'NOT_INITIATED',
    "settlement_status" "OwnerSettlementStatus" NOT NULL DEFAULT 'NOT_CONFIGURED',
    "eligible_for_transfer_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_earnings_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_settlements" (
    "id" UUID NOT NULL,
    "internal_settlement_ref" VARCHAR(36) NOT NULL,
    "earnings_ledger_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "linked_account_id" UUID,
    "booking_id" UUID NOT NULL,
    "payment_record_id" UUID NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "razorpay_transfer_id" VARCHAR(64),
    "razorpay_settlement_id" VARCHAR(64),
    "razorpay_reversal_id" VARCHAR(64),
    "transfer_status" "OwnerTransferStatus" NOT NULL DEFAULT 'NOT_INITIATED',
    "settlement_status" "OwnerSettlementStatus" NOT NULL DEFAULT 'NOT_CONFIGURED',
    "on_hold_until" TIMESTAMP(3),
    "settled_at" TIMESTAMP(3),
    "reversed_at" TIMESTAMP(3),
    "failure_reason" TEXT,
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_reconciliation_records" (
    "id" UUID NOT NULL,
    "payment_record_id" UUID,
    "refund_id" UUID,
    "settlement_id" UUID,
    "booking_id" UUID,
    "trigger_source" VARCHAR(32) NOT NULL,
    "triggered_by_user_id" UUID,
    "previous_state" VARCHAR(64) NOT NULL,
    "provider_state" VARCHAR(64) NOT NULL,
    "resulting_state" VARCHAR(64) NOT NULL,
    "status" "ReconciliationStatus" NOT NULL,
    "discrepancy_code" VARCHAR(64),
    "discrepancy_details" TEXT,
    "resolution_action" TEXT,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "next_retry_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_reconciliation_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID,
    "actor_role" VARCHAR(24),
    "action" VARCHAR(64) NOT NULL,
    "entity_type" VARCHAR(48) NOT NULL,
    "entity_id" VARCHAR(64) NOT NULL,
    "booking_id" UUID,
    "payment_record_id" UUID,
    "summary" TEXT NOT NULL,
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_event_id_key" ON "payment_webhook_events"("event_id");

-- CreateIndex
CREATE INDEX "payment_webhook_events_status_next_retry_at_idx" ON "payment_webhook_events"("status", "next_retry_at");

-- CreateIndex
CREATE INDEX "payment_webhook_events_event_type_received_at_idx" ON "payment_webhook_events"("event_type", "received_at" DESC);

-- CreateIndex
CREATE INDEX "payment_webhook_events_razorpay_payment_id_idx" ON "payment_webhook_events"("razorpay_payment_id");

-- CreateIndex
CREATE INDEX "payment_webhook_events_razorpay_order_id_idx" ON "payment_webhook_events"("razorpay_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_internal_refund_reference_key" ON "payment_refunds"("internal_refund_reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_razorpay_refund_id_key" ON "payment_refunds"("razorpay_refund_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_idempotency_key_key" ON "payment_refunds"("idempotency_key");

-- CreateIndex
CREATE INDEX "payment_refunds_payment_record_id_status_idx" ON "payment_refunds"("payment_record_id", "status");

-- CreateIndex
CREATE INDEX "payment_refunds_booking_id_created_at_idx" ON "payment_refunds"("booking_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_refunds_status_updated_at_idx" ON "payment_refunds"("status", "updated_at");

-- CreateIndex
CREATE INDEX "platform_commission_configs_is_active_effective_from_effect_idx" ON "platform_commission_configs"("is_active", "effective_from", "effective_until");

-- CreateIndex
CREATE UNIQUE INDEX "owner_linked_accounts_owner_id_key" ON "owner_linked_accounts"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "owner_linked_accounts_razorpay_account_id_key" ON "owner_linked_accounts"("razorpay_account_id");

-- CreateIndex
CREATE INDEX "owner_linked_accounts_status_idx" ON "owner_linked_accounts"("status");

-- CreateIndex
CREATE UNIQUE INDEX "owner_earnings_ledger_payment_record_id_key" ON "owner_earnings_ledger"("payment_record_id");

-- CreateIndex
CREATE INDEX "owner_earnings_ledger_owner_id_created_at_idx" ON "owner_earnings_ledger"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "owner_earnings_ledger_booking_id_idx" ON "owner_earnings_ledger"("booking_id");

-- CreateIndex
CREATE INDEX "owner_earnings_ledger_transfer_status_settlement_status_idx" ON "owner_earnings_ledger"("transfer_status", "settlement_status");

-- CreateIndex
CREATE UNIQUE INDEX "owner_settlements_internal_settlement_ref_key" ON "owner_settlements"("internal_settlement_ref");

-- CreateIndex
CREATE UNIQUE INDEX "owner_settlements_razorpay_transfer_id_key" ON "owner_settlements"("razorpay_transfer_id");

-- CreateIndex
CREATE UNIQUE INDEX "owner_settlements_razorpay_reversal_id_key" ON "owner_settlements"("razorpay_reversal_id");

-- CreateIndex
CREATE INDEX "owner_settlements_owner_id_created_at_idx" ON "owner_settlements"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "owner_settlements_transfer_status_settlement_status_idx" ON "owner_settlements"("transfer_status", "settlement_status");

-- CreateIndex
CREATE INDEX "owner_settlements_booking_id_idx" ON "owner_settlements"("booking_id");

-- CreateIndex
CREATE INDEX "payment_reconciliation_records_status_next_retry_at_idx" ON "payment_reconciliation_records"("status", "next_retry_at");

-- CreateIndex
CREATE INDEX "payment_reconciliation_records_payment_record_id_created_at_idx" ON "payment_reconciliation_records"("payment_record_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_reconciliation_records_booking_id_idx" ON "payment_reconciliation_records"("booking_id");

-- CreateIndex
CREATE INDEX "payment_audit_logs_entity_type_entity_id_created_at_idx" ON "payment_audit_logs"("entity_type", "entity_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_audit_logs_booking_id_created_at_idx" ON "payment_audit_logs"("booking_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_audit_logs_payment_record_id_created_at_idx" ON "payment_audit_logs"("payment_record_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "payment_records_receipt_reference_key" ON "payment_records"("receipt_reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_records_razorpay_order_id_key" ON "payment_records"("razorpay_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_records_razorpay_payment_id_key" ON "payment_records"("razorpay_payment_id");

-- CreateIndex
CREATE INDEX "payment_records_customer_id_created_at_idx" ON "payment_records"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_records_payment_obligation_id_idx" ON "payment_records"("payment_obligation_id");

-- CreateIndex
CREATE INDEX "payment_records_attempt_status_updated_at_idx" ON "payment_records"("attempt_status", "updated_at");

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_payment_obligation_id_fkey" FOREIGN KEY ("payment_obligation_id") REFERENCES "payment_obligations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_payment_record_id_fkey" FOREIGN KEY ("payment_record_id") REFERENCES "payment_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_initiated_by_user_id_fkey" FOREIGN KEY ("initiated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_commission_configs" ADD CONSTRAINT "platform_commission_configs_configured_by_admin_id_fkey" FOREIGN KEY ("configured_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_linked_accounts" ADD CONSTRAINT "owner_linked_accounts_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_earnings_ledger" ADD CONSTRAINT "owner_earnings_ledger_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_earnings_ledger" ADD CONSTRAINT "owner_earnings_ledger_payment_record_id_fkey" FOREIGN KEY ("payment_record_id") REFERENCES "payment_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_earnings_ledger" ADD CONSTRAINT "owner_earnings_ledger_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_earnings_ledger" ADD CONSTRAINT "owner_earnings_ledger_commission_config_id_fkey" FOREIGN KEY ("commission_config_id") REFERENCES "platform_commission_configs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_settlements" ADD CONSTRAINT "owner_settlements_earnings_ledger_id_fkey" FOREIGN KEY ("earnings_ledger_id") REFERENCES "owner_earnings_ledger"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_settlements" ADD CONSTRAINT "owner_settlements_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_settlements" ADD CONSTRAINT "owner_settlements_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "owner_linked_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_settlements" ADD CONSTRAINT "owner_settlements_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_settlements" ADD CONSTRAINT "owner_settlements_payment_record_id_fkey" FOREIGN KEY ("payment_record_id") REFERENCES "payment_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliation_records" ADD CONSTRAINT "payment_reconciliation_records_payment_record_id_fkey" FOREIGN KEY ("payment_record_id") REFERENCES "payment_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliation_records" ADD CONSTRAINT "payment_reconciliation_records_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "payment_refunds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliation_records" ADD CONSTRAINT "payment_reconciliation_records_settlement_id_fkey" FOREIGN KEY ("settlement_id") REFERENCES "owner_settlements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliation_records" ADD CONSTRAINT "payment_reconciliation_records_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliation_records" ADD CONSTRAINT "payment_reconciliation_records_triggered_by_user_id_fkey" FOREIGN KEY ("triggered_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_audit_logs" ADD CONSTRAINT "payment_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Financial Integrity Check Constraints
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_amounts_non_negative_check" CHECK ("amount_paise" >= 0 AND "refunded_amount_paise" >= 0 AND "refunded_amount_paise" <= "amount_paise");
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_amount_positive_check" CHECK ("amount_paise" > 0);
ALTER TABLE "platform_commission_configs" ADD CONSTRAINT "platform_commission_configs_bounds_check" CHECK (("percentage_bps" IS NULL OR ("percentage_bps" >= 0 AND "percentage_bps" <= 10000)) AND ("fixed_amount_paise" IS NULL OR "fixed_amount_paise" >= 0));
ALTER TABLE "owner_earnings_ledger" ADD CONSTRAINT "owner_earnings_ledger_amounts_check" CHECK ("gross_amount_paise" >= 0 AND "commission_amount_paise" >= 0 AND "gateway_fee_paise" >= 0 AND "gateway_tax_paise" >= 0 AND "refund_deduction_paise" >= 0);
ALTER TABLE "owner_settlements" ADD CONSTRAINT "owner_settlements_amount_positive_check" CHECK ("amount_paise" > 0);


