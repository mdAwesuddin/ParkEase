-- AlterTable: customer_profiles (notification consent preferences)
ALTER TABLE "customer_profiles"
  ADD COLUMN IF NOT EXISTS "marketing_emails_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "promotional_alerts_enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: owner_profiles (notification consent preferences)
ALTER TABLE "owner_profiles"
  ADD COLUMN IF NOT EXISTS "subscription_alerts_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "campaign_emails_enabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable: subscription_plans (created before platform_commission_configs FK)
CREATE TABLE "subscription_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(48) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "monthly_price_paise" INTEGER NOT NULL,
    "annual_price_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "trial_days" INTEGER NOT NULL DEFAULT 0,
    "grace_period_days" INTEGER NOT NULL DEFAULT 7,
    "max_active_listings" INTEGER,
    "analytics_access" BOOLEAN NOT NULL DEFAULT true,
    "advanced_ai_insights" BOOLEAN NOT NULL DEFAULT false,
    "promotions_allowed" BOOLEAN NOT NULL DEFAULT false,
    "max_active_promotions" INTEGER NOT NULL DEFAULT 0,
    "featured_listing_slots" INTEGER NOT NULL DEFAULT 0,
    "commission_override_bps" INTEGER,
    "razorpay_monthly_plan_id" VARCHAR(80),
    "razorpay_annual_plan_id" VARCHAR(80),
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_until" TIMESTAMP(3),
    "created_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- AlterTable: platform_commission_configs (additive scope overrides, preserves 0% default)
ALTER TABLE "platform_commission_configs"
  ADD COLUMN IF NOT EXISTS "owner_id" UUID,
  ADD COLUMN IF NOT EXISTS "subscription_plan_id" UUID,
  ADD COLUMN IF NOT EXISTS "listing_id" UUID;

-- CreateTable: coupons
CREATE TABLE "coupons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(48) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "discount_type" "DiscountType" NOT NULL,
    "discount_value" INTEGER NOT NULL,
    "min_booking_value_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "total_redemption_limit" INTEGER,
    "current_redemptions" INTEGER NOT NULL DEFAULT 0,
    "per_customer_limit" INTEGER NOT NULL DEFAULT 1,
    "first_booking_only" BOOLEAN NOT NULL DEFAULT false,
    "new_customer_only" BOOLEAN NOT NULL DEFAULT false,
    "stackable" BOOLEAN NOT NULL DEFAULT false,
    "restoration_policy" "CouponRestorationPolicy" NOT NULL DEFAULT 'RESTORE_ON_CANCEL',
    "eligible_listing_ids_json" JSONB NOT NULL DEFAULT '[]',
    "eligible_owner_ids_json" JSONB NOT NULL DEFAULT '[]',
    "eligible_vehicle_types_json" JSONB NOT NULL DEFAULT '[]',
    "eligible_cities_json" JSONB NOT NULL DEFAULT '[]',
    "eligible_customer_ids_json" JSONB NOT NULL DEFAULT '[]',
    "applicable_payment_policies_json" JSONB NOT NULL DEFAULT '[]',
    "valid_time_start" VARCHAR(5),
    "valid_time_end" VARCHAR(5),
    "status" "CouponStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable: coupon_redemptions
CREATE TABLE "coupon_redemptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "coupon_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "discount_applied_paise" INTEGER NOT NULL,
    "original_amount_paise" INTEGER NOT NULL,
    "final_amount_paise" INTEGER NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'APPLIED',
    "restored_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: referral_program_config
CREATE TABLE "referral_program_config" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "config_key" VARCHAR(32) NOT NULL DEFAULT 'default',
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "referrer_reward_type" VARCHAR(32) NOT NULL DEFAULT 'LOYALTY_POINTS',
    "referrer_reward_value" INTEGER NOT NULL DEFAULT 0,
    "referred_reward_type" VARCHAR(32) NOT NULL DEFAULT 'LOYALTY_POINTS',
    "referred_reward_value" INTEGER NOT NULL DEFAULT 0,
    "min_qualifying_booking_paise" INTEGER NOT NULL DEFAULT 0,
    "qualifying_booking_status" VARCHAR(24) NOT NULL DEFAULT 'COMPLETED',
    "require_paid_booking" BOOLEAN NOT NULL DEFAULT true,
    "max_referrals_per_customer" INTEGER NOT NULL DEFAULT 20,
    "referral_expiry_days" INTEGER NOT NULL DEFAULT 30,
    "reward_expiry_days" INTEGER NOT NULL DEFAULT 90,
    "starts_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "updated_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referral_program_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable: referral_codes
CREATE TABLE "referral_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "total_signups" INTEGER NOT NULL DEFAULT 0,
    "total_qualified" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referral_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable: referral_transactions
CREATE TABLE "referral_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "referral_code_id" UUID NOT NULL,
    "referrer_user_id" UUID NOT NULL,
    "referred_user_id" UUID NOT NULL,
    "qualifying_booking_id" UUID,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "referrer_reward_value" INTEGER NOT NULL DEFAULT 0,
    "referred_reward_value" INTEGER NOT NULL DEFAULT 0,
    "reward_unit" VARCHAR(24) NOT NULL DEFAULT 'POINTS',
    "fraud_flag_reason" TEXT,
    "qualified_at" TIMESTAMP(3),
    "rewarded_at" TIMESTAMP(3),
    "reversed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referral_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: loyalty_program_config
CREATE TABLE "loyalty_program_config" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "config_key" VARCHAR(32) NOT NULL DEFAULT 'default',
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "points_per_100_inr" INTEGER NOT NULL DEFAULT 0,
    "earn_basis" VARCHAR(32) NOT NULL DEFAULT 'DISCOUNTED_AMOUNT',
    "point_redemption_value_paise" INTEGER NOT NULL DEFAULT 0,
    "min_points_to_redeem" INTEGER NOT NULL DEFAULT 100,
    "max_redemption_pct_bps" INTEGER NOT NULL DEFAULT 2000,
    "points_expiry_days" INTEGER NOT NULL DEFAULT 180,
    "tiers_json" JSONB NOT NULL DEFAULT '[]',
    "updated_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "loyalty_program_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable: loyalty_accounts
CREATE TABLE "loyalty_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "points_balance" INTEGER NOT NULL DEFAULT 0,
    "lifetime_earned_points" INTEGER NOT NULL DEFAULT 0,
    "lifetime_redeemed_points" INTEGER NOT NULL DEFAULT 0,
    "current_tier" VARCHAR(48) NOT NULL DEFAULT 'Member',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable: loyalty_transactions
CREATE TABLE "loyalty_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "booking_id" UUID,
    "referral_transaction_id" UUID,
    "type" "LoyaltyTransactionType" NOT NULL,
    "points_delta" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "expires_at" TIMESTAMP(3),
    "expired_processed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: owner_subscriptions
CREATE TABLE "owner_subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "billing_interval" "BillingInterval" NOT NULL DEFAULT 'MONTHLY',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'TRIALING',
    "razorpay_subscription_id" VARCHAR(80),
    "razorpay_customer_id" VARCHAR(80),
    "current_period_start" TIMESTAMP(3) NOT NULL,
    "current_period_end" TIMESTAMP(3) NOT NULL,
    "trial_ends_at" TIMESTAMP(3),
    "grace_period_ends_at" TIMESTAMP(3),
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "cancelled_at" TIMESTAMP(3),
    "cancellation_reason" TEXT,
    "plan_snapshot_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: subscription_payments
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subscription_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "billing_period_start" TIMESTAMP(3) NOT NULL,
    "billing_period_end" TIMESTAMP(3) NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" "SubscriptionPaymentStatus" NOT NULL DEFAULT 'CREATED',
    "razorpay_order_id" VARCHAR(80),
    "razorpay_payment_id" VARCHAR(80),
    "razorpay_invoice_id" VARCHAR(80),
    "signature_verified" BOOLEAN NOT NULL DEFAULT false,
    "invoice_reference" VARCHAR(48) NOT NULL,
    "failure_reason" TEXT,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable: featured_listing_packages
CREATE TABLE "featured_listing_packages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(48) NOT NULL,
    "name" VARCHAR(140) NOT NULL,
    "description" TEXT,
    "placement_type" "FeaturedPlacementType" NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "boost_priority" INTEGER NOT NULL DEFAULT 10,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "featured_listing_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable: featured_listings
CREATE TABLE "featured_listings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "listing_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "placement_type" "FeaturedPlacementType" NOT NULL,
    "status" "FeaturedListingStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "target_city" VARCHAR(120),
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "funded_by_subscription_entitlement" BOOLEAN NOT NULL DEFAULT false,
    "razorpay_order_id" VARCHAR(80),
    "razorpay_payment_id" VARCHAR(80),
    "impressions_count" INTEGER NOT NULL DEFAULT 0,
    "clicks_count" INTEGER NOT NULL DEFAULT 0,
    "paused_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "featured_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable: promotion_campaigns
CREATE TABLE "promotion_campaigns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "eligible_listing_ids_json" JSONB NOT NULL DEFAULT '[]',
    "discount_type" "DiscountType" NOT NULL,
    "discount_value" INTEGER NOT NULL,
    "min_booking_duration_minutes" INTEGER NOT NULL DEFAULT 60,
    "max_discount_paise" INTEGER,
    "applicable_vehicle_types_json" JSONB NOT NULL DEFAULT '[]',
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "usage_limit" INTEGER,
    "current_usage" INTEGER NOT NULL DEFAULT 0,
    "budget_cap_paise" INTEGER,
    "budget_spent_paise" INTEGER NOT NULL DEFAULT 0,
    "stackable_with_coupons" BOOLEAN NOT NULL DEFAULT false,
    "status" "PromotionCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "admin_disabled_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promotion_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable: promotion_redemptions
CREATE TABLE "promotion_redemptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "discount_applied_paise" INTEGER NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'APPLIED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: growth_campaigns
CREATE TABLE "growth_campaigns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "campaign_type" "GrowthCampaignType" NOT NULL,
    "status" "GrowthCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "budget_cap_paise" INTEGER NOT NULL DEFAULT 0,
    "budget_spent_paise" INTEGER NOT NULL DEFAULT 0,
    "target_audience_json" JSONB NOT NULL DEFAULT '{}',
    "linked_coupon_id" UUID,
    "linked_config_json" JSONB,
    "impressions_count" INTEGER NOT NULL DEFAULT 0,
    "redemptions_count" INTEGER NOT NULL DEFAULT 0,
    "created_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "growth_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable: customer_acquisition_events
CREATE TABLE "customer_acquisition_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "event_type" VARCHAR(48) NOT NULL,
    "source" VARCHAR(48) NOT NULL DEFAULT 'DIRECT',
    "city" VARCHAR(120),
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_acquisition_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");
CREATE INDEX "subscription_plans_is_active_effective_from_idx" ON "subscription_plans"("is_active", "effective_from");

CREATE INDEX "platform_commission_configs_owner_id_is_active_idx" ON "platform_commission_configs"("owner_id", "is_active");
CREATE INDEX "platform_commission_configs_subscription_plan_id_is_active_idx" ON "platform_commission_configs"("subscription_plan_id", "is_active");
CREATE INDEX "platform_commission_configs_listing_id_is_active_idx" ON "platform_commission_configs"("listing_id", "is_active");

CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");
CREATE INDEX "coupons_status_starts_at_expires_at_idx" ON "coupons"("status", "starts_at", "expires_at");
CREATE INDEX "coupons_code_idx" ON "coupons"("code");

CREATE UNIQUE INDEX "coupon_redemptions_booking_id_key" ON "coupon_redemptions"("booking_id");
CREATE INDEX "coupon_redemptions_coupon_id_customer_id_status_idx" ON "coupon_redemptions"("coupon_id", "customer_id", "status");
CREATE INDEX "coupon_redemptions_customer_id_created_at_idx" ON "coupon_redemptions"("customer_id", "created_at" DESC);

CREATE UNIQUE INDEX "referral_program_config_config_key_key" ON "referral_program_config"("config_key");
CREATE UNIQUE INDEX "referral_codes_customer_id_key" ON "referral_codes"("customer_id");
CREATE UNIQUE INDEX "referral_codes_code_key" ON "referral_codes"("code");
CREATE INDEX "referral_codes_code_idx" ON "referral_codes"("code");

CREATE UNIQUE INDEX "referral_transactions_referred_user_id_key" ON "referral_transactions"("referred_user_id");
CREATE UNIQUE INDEX "referral_transactions_qualifying_booking_id_key" ON "referral_transactions"("qualifying_booking_id");
CREATE INDEX "referral_transactions_referrer_user_id_status_created_at_idx" ON "referral_transactions"("referrer_user_id", "status", "created_at" DESC);
CREATE INDEX "referral_transactions_status_created_at_idx" ON "referral_transactions"("status", "created_at" DESC);

CREATE UNIQUE INDEX "loyalty_program_config_config_key_key" ON "loyalty_program_config"("config_key");
CREATE UNIQUE INDEX "loyalty_accounts_customer_id_key" ON "loyalty_accounts"("customer_id");

CREATE UNIQUE INDEX "loyalty_transactions_idempotency_key_key" ON "loyalty_transactions"("idempotency_key");
CREATE INDEX "loyalty_transactions_customer_id_created_at_idx" ON "loyalty_transactions"("customer_id", "created_at" DESC);
CREATE INDEX "loyalty_transactions_booking_id_type_idx" ON "loyalty_transactions"("booking_id", "type");
CREATE INDEX "loyalty_transactions_type_expired_processed_expires_at_idx" ON "loyalty_transactions"("type", "expired_processed", "expires_at");

CREATE UNIQUE INDEX "owner_subscriptions_razorpay_subscription_id_key" ON "owner_subscriptions"("razorpay_subscription_id");
CREATE INDEX "owner_subscriptions_owner_id_status_created_at_idx" ON "owner_subscriptions"("owner_id", "status", "created_at" DESC);
CREATE INDEX "owner_subscriptions_status_current_period_end_idx" ON "owner_subscriptions"("status", "current_period_end");

CREATE UNIQUE INDEX "subscription_payments_razorpay_order_id_key" ON "subscription_payments"("razorpay_order_id");
CREATE UNIQUE INDEX "subscription_payments_razorpay_payment_id_key" ON "subscription_payments"("razorpay_payment_id");
CREATE UNIQUE INDEX "subscription_payments_razorpay_invoice_id_key" ON "subscription_payments"("razorpay_invoice_id");
CREATE UNIQUE INDEX "subscription_payments_invoice_reference_key" ON "subscription_payments"("invoice_reference");
CREATE INDEX "subscription_payments_owner_id_created_at_idx" ON "subscription_payments"("owner_id", "created_at" DESC);
CREATE INDEX "subscription_payments_subscription_id_created_at_idx" ON "subscription_payments"("subscription_id", "created_at" DESC);

CREATE UNIQUE INDEX "featured_listing_packages_code_key" ON "featured_listing_packages"("code");
CREATE INDEX "featured_listing_packages_is_active_placement_type_idx" ON "featured_listing_packages"("is_active", "placement_type");

CREATE UNIQUE INDEX "featured_listings_razorpay_order_id_key" ON "featured_listings"("razorpay_order_id");
CREATE UNIQUE INDEX "featured_listings_razorpay_payment_id_key" ON "featured_listings"("razorpay_payment_id");
CREATE INDEX "featured_listings_status_starts_at_ends_at_idx" ON "featured_listings"("status", "starts_at", "ends_at");
CREATE INDEX "featured_listings_listing_id_status_idx" ON "featured_listings"("listing_id", "status");
CREATE INDEX "featured_listings_owner_id_created_at_idx" ON "featured_listings"("owner_id", "created_at" DESC);

CREATE INDEX "promotion_campaigns_owner_id_status_starts_at_ends_at_idx" ON "promotion_campaigns"("owner_id", "status", "starts_at", "ends_at");
CREATE INDEX "promotion_campaigns_status_starts_at_ends_at_idx" ON "promotion_campaigns"("status", "starts_at", "ends_at");

CREATE UNIQUE INDEX "promotion_redemptions_booking_id_key" ON "promotion_redemptions"("booking_id");
CREATE INDEX "promotion_redemptions_campaign_id_created_at_idx" ON "promotion_redemptions"("campaign_id", "created_at" DESC);

CREATE INDEX "growth_campaigns_status_campaign_type_starts_at_ends_at_idx" ON "growth_campaigns"("status", "campaign_type", "starts_at", "ends_at");

CREATE INDEX "customer_acquisition_events_event_type_created_at_idx" ON "customer_acquisition_events"("event_type", "created_at" DESC);
CREATE INDEX "customer_acquisition_events_source_created_at_idx" ON "customer_acquisition_events"("source", "created_at" DESC);
CREATE INDEX "customer_acquisition_events_city_created_at_idx" ON "customer_acquisition_events"("city", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "platform_commission_configs" ADD CONSTRAINT "platform_commission_configs_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "platform_commission_configs" ADD CONSTRAINT "platform_commission_configs_subscription_plan_id_fkey" FOREIGN KEY ("subscription_plan_id") REFERENCES "subscription_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "platform_commission_configs" ADD CONSTRAINT "platform_commission_configs_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "coupons" ADD CONSTRAINT "coupons_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "referral_transactions" ADD CONSTRAINT "referral_transactions_referral_code_id_fkey" FOREIGN KEY ("referral_code_id") REFERENCES "referral_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "referral_transactions" ADD CONSTRAINT "referral_transactions_referrer_user_id_fkey" FOREIGN KEY ("referrer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "referral_transactions" ADD CONSTRAINT "referral_transactions_referred_user_id_fkey" FOREIGN KEY ("referred_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "referral_transactions" ADD CONSTRAINT "referral_transactions_qualifying_booking_id_fkey" FOREIGN KEY ("qualifying_booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_referral_transaction_id_fkey" FOREIGN KEY ("referral_transaction_id") REFERENCES "referral_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "owner_subscriptions" ADD CONSTRAINT "owner_subscriptions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "owner_subscriptions" ADD CONSTRAINT "owner_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "owner_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "featured_listing_packages" ADD CONSTRAINT "featured_listing_packages_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "featured_listings" ADD CONSTRAINT "featured_listings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "featured_listings" ADD CONSTRAINT "featured_listings_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "featured_listings" ADD CONSTRAINT "featured_listings_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "featured_listing_packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "promotion_campaigns" ADD CONSTRAINT "promotion_campaigns_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "growth_campaigns" ADD CONSTRAINT "growth_campaigns_linked_coupon_id_fkey" FOREIGN KEY ("linked_coupon_id") REFERENCES "coupons"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "growth_campaigns" ADD CONSTRAINT "growth_campaigns_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_acquisition_events" ADD CONSTRAINT "customer_acquisition_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
