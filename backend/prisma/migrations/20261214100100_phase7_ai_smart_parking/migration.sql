-- CreateTable
CREATE TABLE "ai_settings_config" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "config_key" VARCHAR(32) NOT NULL DEFAULT 'default',
    "ai_enabled" BOOLEAN NOT NULL DEFAULT false,
    "enabled_features_json" JSONB NOT NULL,
    "daily_global_request_limit" INTEGER NOT NULL DEFAULT 1000,
    "daily_per_user_request_limit" INTEGER NOT NULL DEFAULT 30,
    "max_input_chars" INTEGER NOT NULL DEFAULT 2000,
    "max_output_tokens" INTEGER NOT NULL DEFAULT 1500,
    "request_timeout_ms" INTEGER NOT NULL DEFAULT 15000,
    "cache_enabled" BOOLEAN NOT NULL DEFAULT true,
    "cache_ttl_seconds" INTEGER NOT NULL DEFAULT 300,
    "personalization_enabled" BOOLEAN NOT NULL DEFAULT true,
    "conversation_retention_days" INTEGER NOT NULL DEFAULT 30,
    "updated_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_settings_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "user_role" "Role",
    "feature" "AIFeatureType" NOT NULL,
    "provider" "AIProviderType" NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "prompt_tokens" INTEGER NOT NULL DEFAULT 0,
    "completion_tokens" INTEGER NOT NULL DEFAULT 0,
    "total_tokens" INTEGER NOT NULL DEFAULT 0,
    "estimated_cost_usd_micros" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "cached" BOOLEAN NOT NULL DEFAULT false,
    "fallback_used" BOOLEAN NOT NULL DEFAULT false,
    "error_code" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_ai_preferences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "personalization_enabled" BOOLEAN NOT NULL DEFAULT true,
    "preferred_vehicle_type" "VehicleType",
    "preferred_category" "ParkingCategory",
    "preferred_amenities_json" JSONB NOT NULL DEFAULT '[]',
    "preferred_city" VARCHAR(120),
    "max_hourly_budget_paise" INTEGER,
    "recent_search_queries_json" JSONB NOT NULL DEFAULT '[]',
    "cleared_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_ai_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "context_type" VARCHAR(32) NOT NULL DEFAULT 'PARKING_ASSISTANT',
    "title" VARCHAR(160) NOT NULL,
    "escalated_ticket_id" UUID,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversation_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "role" "AIMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "grounding_refs_json" JSONB,
    "provider_used" VARCHAR(48),
    "fallback_used" BOOLEAN NOT NULL DEFAULT false,
    "flagged_incorrect" BOOLEAN NOT NULL DEFAULT false,
    "flag_reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_conversation_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_recommendation_feedback" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "listing_id" UUID NOT NULL,
    "feature" "AIFeatureType" NOT NULL DEFAULT 'RECOMMENDATIONS',
    "feedback_kind" "AIFeedbackKind" NOT NULL,
    "rank_position" INTEGER,
    "score_snapshot" INTEGER,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_recommendation_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_demand_forecasts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "listing_id" UUID,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "horizon_days" INTEGER NOT NULL,
    "insufficient_data" BOOLEAN NOT NULL DEFAULT false,
    "historical_days_analyzed" INTEGER NOT NULL DEFAULT 0,
    "historical_bookings_count" INTEGER NOT NULL DEFAULT 0,
    "methodology" VARCHAR(120) NOT NULL,
    "confidence_level" VARCHAR(24) NOT NULL,
    "backtest_mae" DECIMAL(8,3),
    "forecast_json" JSONB NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_demand_forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pricing_recommendations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "vehicle_type" "VehicleType",
    "current_hourly_rate_paise" INTEGER NOT NULL,
    "suggested_min_hourly_paise" INTEGER NOT NULL,
    "suggested_max_hourly_paise" INTEGER NOT NULL,
    "suggested_target_hourly_paise" INTEGER NOT NULL,
    "comparable_count" INTEGER NOT NULL DEFAULT 0,
    "confidence_level" VARCHAR(24) NOT NULL,
    "factors_json" JSONB NOT NULL,
    "considerations_json" JSONB NOT NULL,
    "status" "PricingRecommendationStatus" NOT NULL DEFAULT 'SUGGESTED',
    "acted_by_user_id" UUID,
    "acted_at" TIMESTAMP(3),
    "applied_hourly_rate_paise" INTEGER,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pricing_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_pricing_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "listing_id" UUID NOT NULL,
    "vehicle_type" "VehicleType",
    "previous_hourly_rate_paise" INTEGER,
    "new_hourly_rate_paise" INTEGER NOT NULL,
    "previous_daily_rate_paise" INTEGER,
    "new_daily_rate_paise" INTEGER,
    "changed_by_user_id" UUID NOT NULL,
    "source" VARCHAR(48) NOT NULL,
    "pricing_recommendation_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_pricing_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_insight_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "scope" "AIInsightScope" NOT NULL,
    "category" VARCHAR(64) NOT NULL,
    "owner_id" UUID,
    "generated_by_user_id" UUID,
    "date_from" TIMESTAMP(3),
    "date_to" TIMESTAMP(3),
    "metrics_snapshot_json" JSONB NOT NULL,
    "summary_text" TEXT NOT NULL,
    "highlights_json" JSONB NOT NULL,
    "ai_enhanced" BOOLEAN NOT NULL DEFAULT false,
    "provider_used" VARCHAR(48),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_insight_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_settings_config_config_key_key" ON "ai_settings_config"("config_key");

-- CreateIndex
CREATE INDEX "ai_usage_records_created_at_idx" ON "ai_usage_records"("created_at" DESC);
CREATE INDEX "ai_usage_records_user_id_created_at_idx" ON "ai_usage_records"("user_id", "created_at" DESC);
CREATE INDEX "ai_usage_records_feature_created_at_idx" ON "ai_usage_records"("feature", "created_at" DESC);
CREATE INDEX "ai_usage_records_provider_model_created_at_idx" ON "ai_usage_records"("provider", "model", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "customer_ai_preferences_user_id_key" ON "customer_ai_preferences"("user_id");

-- CreateIndex
CREATE INDEX "ai_conversations_user_id_updated_at_idx" ON "ai_conversations"("user_id", "updated_at" DESC);
CREATE INDEX "ai_conversations_expires_at_idx" ON "ai_conversations"("expires_at");

-- CreateIndex
CREATE INDEX "ai_conversation_messages_conversation_id_created_at_idx" ON "ai_conversation_messages"("conversation_id", "created_at" ASC);

-- CreateIndex
CREATE INDEX "ai_recommendation_feedback_listing_id_created_at_idx" ON "ai_recommendation_feedback"("listing_id", "created_at" DESC);
CREATE INDEX "ai_recommendation_feedback_user_id_created_at_idx" ON "ai_recommendation_feedback"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "owner_demand_forecasts_owner_id_generated_at_idx" ON "owner_demand_forecasts"("owner_id", "generated_at" DESC);
CREATE INDEX "owner_demand_forecasts_listing_id_generated_at_idx" ON "owner_demand_forecasts"("listing_id", "generated_at" DESC);

-- CreateIndex
CREATE INDEX "pricing_recommendations_owner_id_created_at_idx" ON "pricing_recommendations"("owner_id", "created_at" DESC);
CREATE INDEX "pricing_recommendations_listing_id_status_idx" ON "pricing_recommendations"("listing_id", "status");

-- CreateIndex
CREATE INDEX "listing_pricing_history_listing_id_created_at_idx" ON "listing_pricing_history"("listing_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ai_insight_records_scope_category_created_at_idx" ON "ai_insight_records"("scope", "category", "created_at" DESC);
CREATE INDEX "ai_insight_records_owner_id_created_at_idx" ON "ai_insight_records"("owner_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "ai_settings_config" ADD CONSTRAINT "ai_settings_config_updated_by_admin_id_fkey" FOREIGN KEY ("updated_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_ai_preferences" ADD CONSTRAINT "customer_ai_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversation_messages" ADD CONSTRAINT "ai_conversation_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_recommendation_feedback" ADD CONSTRAINT "ai_recommendation_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_recommendation_feedback" ADD CONSTRAINT "ai_recommendation_feedback_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_demand_forecasts" ADD CONSTRAINT "owner_demand_forecasts_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "owner_demand_forecasts" ADD CONSTRAINT "owner_demand_forecasts_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_recommendations" ADD CONSTRAINT "pricing_recommendations_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pricing_recommendations" ADD CONSTRAINT "pricing_recommendations_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pricing_recommendations" ADD CONSTRAINT "pricing_recommendations_acted_by_user_id_fkey" FOREIGN KEY ("acted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_pricing_history" ADD CONSTRAINT "listing_pricing_history_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_pricing_history" ADD CONSTRAINT "listing_pricing_history_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "listing_pricing_history" ADD CONSTRAINT "listing_pricing_history_pricing_recommendation_id_fkey" FOREIGN KEY ("pricing_recommendation_id") REFERENCES "pricing_recommendations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_insight_records" ADD CONSTRAINT "ai_insight_records_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_insight_records" ADD CONSTRAINT "ai_insight_records_generated_by_user_id_fkey" FOREIGN KEY ("generated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
