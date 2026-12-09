-- AlterTable
ALTER TABLE "customer_profiles" ADD COLUMN     "phone" VARCHAR(32);

-- AlterTable
ALTER TABLE "owner_profiles" ADD COLUMN     "address_line1" VARCHAR(240),
ADD COLUMN     "address_line2" VARCHAR(240),
ADD COLUMN     "business_email" VARCHAR(320),
ADD COLUMN     "business_phone" VARCHAR(32),
ADD COLUMN     "business_registration_number" VARCHAR(120),
ADD COLUMN     "business_type" VARCHAR(80),
ADD COLUMN     "city" VARCHAR(120),
ADD COLUMN     "country" VARCHAR(100),
ADD COLUMN     "information_request_message" TEXT,
ADD COLUMN     "phone" VARCHAR(32),
ADD COLUMN     "postal_code" VARCHAR(24),
ADD COLUMN     "rejection_reason" TEXT,
ADD COLUMN     "reviewed_at" TIMESTAMP(3),
ADD COLUMN     "reviewed_by_user_id" UUID,
ADD COLUMN     "state" VARCHAR(120),
ADD COLUMN     "submitted_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "parking_listings" ADD COLUMN     "average_rating" DECIMAL(3,2),
ADD COLUMN     "review_count" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "last_active_at" TIMESTAMP(3),
ADD COLUMN     "suspended_at" TIMESTAMP(3),
ADD COLUMN     "suspension_reason" TEXT;

-- CreateTable
CREATE TABLE "owner_verification_submissions" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "OwnerVerificationStatus" NOT NULL,
    "profile_snapshot" JSONB NOT NULL,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by_user_id" UUID,
    "decision_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_verification_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_verification_documents" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "label" VARCHAR(160),
    "original_file_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "review_status" "DocumentReviewStatus" NOT NULL DEFAULT 'PENDING',
    "review_reason" TEXT,
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMP(3),
    "replaced_by_document_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_verification_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_verification_reviews" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" VARCHAR(48) NOT NULL,
    "previous_status" "OwnerVerificationStatus" NOT NULL,
    "new_status" "OwnerVerificationStatus" NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_verification_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_account_actions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "target_role" "Role" NOT NULL,
    "action_type" "AccountActionType" NOT NULL,
    "previous_status" "AccountStatus" NOT NULL,
    "new_status" "AccountStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "actor_user_id" UUID,
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_account_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_reviews" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" VARCHAR(160),
    "comment" TEXT NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    "moderation_reason" TEXT,
    "moderated_by_user_id" UUID,
    "moderated_at" TIMESTAMP(3),
    "edited_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_review_responses" (
    "id" UUID NOT NULL,
    "review_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    "moderation_reason" TEXT,
    "moderated_by_user_id" UUID,
    "moderated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_review_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_moderation_actions" (
    "id" UUID NOT NULL,
    "review_id" UUID NOT NULL,
    "target_part" VARCHAR(24) NOT NULL DEFAULT 'REVIEW',
    "actor_user_id" UUID,
    "previous_status" "ReviewStatus" NOT NULL,
    "new_status" "ReviewStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_moderation_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_reports" (
    "id" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "target_type" "ReportTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "listing_id" UUID,
    "booking_id" UUID,
    "review_id" UUID,
    "reported_user_id" UUID,
    "category" "ReportCategory" NOT NULL,
    "description" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'NEW',
    "assigned_admin_id" UUID,
    "resolution_note" TEXT,
    "resolved_by_user_id" UUID,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketplace_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "ticket_reference" VARCHAR(32) NOT NULL,
    "creator_user_id" UUID NOT NULL,
    "creator_role" "Role" NOT NULL,
    "booking_id" UUID,
    "category" "SupportTicketCategory" NOT NULL,
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'MEDIUM',
    "subject" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "assigned_admin_id" UUID,
    "resolution_summary" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ticket_messages" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "sender_user_id" UUID NOT NULL,
    "sender_role" "Role" NOT NULL,
    "body" TEXT NOT NULL,
    "is_internal_note" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ticket_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ticket_attachments" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "message_id" UUID,
    "uploader_user_id" UUID NOT NULL,
    "original_file_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ticket_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_disputes" (
    "id" UUID NOT NULL,
    "dispute_reference" VARCHAR(32) NOT NULL,
    "booking_id" UUID NOT NULL,
    "raised_by_user_id" UUID NOT NULL,
    "raised_by_role" "Role" NOT NULL,
    "reason" "DisputeReason" NOT NULL,
    "description" TEXT NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "assigned_admin_id" UUID,
    "resolution_summary" TEXT,
    "resolution_outcome" VARCHAR(48),
    "linked_refund_id" UUID,
    "resolved_by_user_id" UUID,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispute_messages" (
    "id" UUID NOT NULL,
    "dispute_id" UUID NOT NULL,
    "sender_user_id" UUID NOT NULL,
    "sender_role" "Role" NOT NULL,
    "body" TEXT NOT NULL,
    "is_internal_note" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispute_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispute_evidence" (
    "id" UUID NOT NULL,
    "dispute_id" UUID NOT NULL,
    "uploader_user_id" UUID NOT NULL,
    "original_file_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "mime_type" VARCHAR(80) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "caption" VARCHAR(240),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispute_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispute_status_history" (
    "id" UUID NOT NULL,
    "dispute_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "previous_status" "DisputeStatus" NOT NULL,
    "new_status" "DisputeStatus" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispute_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operational_risk_flags" (
    "id" UUID NOT NULL,
    "entity_type" VARCHAR(32) NOT NULL,
    "entity_id" UUID NOT NULL,
    "user_id" UUID,
    "listing_id" UUID,
    "signal_type" "RiskSignalType" NOT NULL,
    "severity" "RiskSeverity" NOT NULL DEFAULT 'MEDIUM',
    "status" "RiskFlagStatus" NOT NULL DEFAULT 'OPEN',
    "score" INTEGER NOT NULL DEFAULT 50,
    "summary" TEXT NOT NULL,
    "details_json" JSONB,
    "reviewed_by_user_id" UUID,
    "review_note" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operational_risk_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" VARCHAR(64) NOT NULL,
    "entity_type" VARCHAR(48) NOT NULL,
    "entity_id" VARCHAR(64) NOT NULL,
    "correlation_id" VARCHAR(64),
    "reason" TEXT,
    "before_json" JSONB,
    "after_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "owner_verification_submissions_owner_id_submitted_at_idx" ON "owner_verification_submissions"("owner_id", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "owner_verification_submissions_status_submitted_at_idx" ON "owner_verification_submissions"("status", "submitted_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "owner_verification_submissions_owner_id_version_key" ON "owner_verification_submissions"("owner_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "owner_verification_documents_storage_key_key" ON "owner_verification_documents"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "owner_verification_documents_replaced_by_document_id_key" ON "owner_verification_documents"("replaced_by_document_id");

-- CreateIndex
CREATE INDEX "owner_verification_documents_owner_id_is_active_created_at_idx" ON "owner_verification_documents"("owner_id", "is_active", "created_at" DESC);

-- CreateIndex
CREATE INDEX "owner_verification_documents_owner_id_category_idx" ON "owner_verification_documents"("owner_id", "category");

-- CreateIndex
CREATE INDEX "owner_verification_documents_review_status_idx" ON "owner_verification_documents"("review_status");

-- CreateIndex
CREATE INDEX "owner_verification_reviews_owner_id_created_at_idx" ON "owner_verification_reviews"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "user_account_actions_user_id_created_at_idx" ON "user_account_actions"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "user_account_actions_target_role_action_type_created_at_idx" ON "user_account_actions"("target_role", "action_type", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "customer_reviews_booking_id_key" ON "customer_reviews"("booking_id");

-- CreateIndex
CREATE INDEX "customer_reviews_listing_id_status_created_at_idx" ON "customer_reviews"("listing_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "customer_reviews_customer_id_created_at_idx" ON "customer_reviews"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "customer_reviews_status_created_at_idx" ON "customer_reviews"("status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "owner_review_responses_review_id_key" ON "owner_review_responses"("review_id");

-- CreateIndex
CREATE INDEX "owner_review_responses_owner_id_created_at_idx" ON "owner_review_responses"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "review_moderation_actions_review_id_created_at_idx" ON "review_moderation_actions"("review_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "marketplace_reports_status_created_at_idx" ON "marketplace_reports"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "marketplace_reports_target_type_target_id_idx" ON "marketplace_reports"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "marketplace_reports_reporter_user_id_target_type_target_id_idx" ON "marketplace_reports"("reporter_user_id", "target_type", "target_id");

-- CreateIndex
CREATE INDEX "marketplace_reports_reported_user_id_idx" ON "marketplace_reports"("reported_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_ticket_reference_key" ON "support_tickets"("ticket_reference");

-- CreateIndex
CREATE INDEX "support_tickets_creator_user_id_created_at_idx" ON "support_tickets"("creator_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "support_tickets_status_priority_created_at_idx" ON "support_tickets"("status", "priority", "created_at" DESC);

-- CreateIndex
CREATE INDEX "support_tickets_assigned_admin_id_status_idx" ON "support_tickets"("assigned_admin_id", "status");

-- CreateIndex
CREATE INDEX "support_ticket_messages_ticket_id_created_at_idx" ON "support_ticket_messages"("ticket_id", "created_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "support_ticket_attachments_storage_key_key" ON "support_ticket_attachments"("storage_key");

-- CreateIndex
CREATE INDEX "support_ticket_attachments_ticket_id_created_at_idx" ON "support_ticket_attachments"("ticket_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "booking_disputes_dispute_reference_key" ON "booking_disputes"("dispute_reference");

-- CreateIndex
CREATE INDEX "booking_disputes_booking_id_created_at_idx" ON "booking_disputes"("booking_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "booking_disputes_raised_by_user_id_created_at_idx" ON "booking_disputes"("raised_by_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "booking_disputes_status_created_at_idx" ON "booking_disputes"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "dispute_messages_dispute_id_created_at_idx" ON "dispute_messages"("dispute_id", "created_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "dispute_evidence_storage_key_key" ON "dispute_evidence"("storage_key");

-- CreateIndex
CREATE INDEX "dispute_evidence_dispute_id_created_at_idx" ON "dispute_evidence"("dispute_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "dispute_status_history_dispute_id_created_at_idx" ON "dispute_status_history"("dispute_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "operational_risk_flags_status_severity_created_at_idx" ON "operational_risk_flags"("status", "severity", "created_at" DESC);

-- CreateIndex
CREATE INDEX "operational_risk_flags_entity_type_entity_id_signal_type_idx" ON "operational_risk_flags"("entity_type", "entity_id", "signal_type");

-- CreateIndex
CREATE INDEX "operational_risk_flags_user_id_status_idx" ON "operational_risk_flags"("user_id", "status");

-- CreateIndex
CREATE INDEX "admin_audit_logs_entity_type_entity_id_created_at_idx" ON "admin_audit_logs"("entity_type", "entity_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_audit_logs_actor_user_id_created_at_idx" ON "admin_audit_logs"("actor_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_audit_logs_action_created_at_idx" ON "admin_audit_logs"("action", "created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_audit_logs_created_at_idx" ON "admin_audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "owner_profiles_submitted_at_idx" ON "owner_profiles"("submitted_at" DESC);

-- CreateIndex
CREATE INDEX "users_created_at_idx" ON "users"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "owner_profiles" ADD CONSTRAINT "owner_profiles_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_verification_submissions" ADD CONSTRAINT "owner_verification_submissions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_verification_submissions" ADD CONSTRAINT "owner_verification_submissions_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_verification_documents" ADD CONSTRAINT "owner_verification_documents_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_verification_documents" ADD CONSTRAINT "owner_verification_documents_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_verification_documents" ADD CONSTRAINT "owner_verification_documents_replaced_by_document_id_fkey" FOREIGN KEY ("replaced_by_document_id") REFERENCES "owner_verification_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_verification_reviews" ADD CONSTRAINT "owner_verification_reviews_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_verification_reviews" ADD CONSTRAINT "owner_verification_reviews_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_account_actions" ADD CONSTRAINT "user_account_actions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_account_actions" ADD CONSTRAINT "user_account_actions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_reviews" ADD CONSTRAINT "customer_reviews_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_reviews" ADD CONSTRAINT "customer_reviews_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_reviews" ADD CONSTRAINT "customer_reviews_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_reviews" ADD CONSTRAINT "customer_reviews_moderated_by_user_id_fkey" FOREIGN KEY ("moderated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_review_responses" ADD CONSTRAINT "owner_review_responses_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "customer_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_review_responses" ADD CONSTRAINT "owner_review_responses_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_review_responses" ADD CONSTRAINT "owner_review_responses_moderated_by_user_id_fkey" FOREIGN KEY ("moderated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_moderation_actions" ADD CONSTRAINT "review_moderation_actions_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "customer_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_moderation_actions" ADD CONSTRAINT "review_moderation_actions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reports" ADD CONSTRAINT "marketplace_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reports" ADD CONSTRAINT "marketplace_reports_reported_user_id_fkey" FOREIGN KEY ("reported_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reports" ADD CONSTRAINT "marketplace_reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reports" ADD CONSTRAINT "marketplace_reports_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reports" ADD CONSTRAINT "marketplace_reports_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "customer_reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reports" ADD CONSTRAINT "marketplace_reports_assigned_admin_id_fkey" FOREIGN KEY ("assigned_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_reports" ADD CONSTRAINT "marketplace_reports_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_creator_user_id_fkey" FOREIGN KEY ("creator_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assigned_admin_id_fkey" FOREIGN KEY ("assigned_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_messages" ADD CONSTRAINT "support_ticket_messages_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_attachments" ADD CONSTRAINT "support_ticket_attachments_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_attachments" ADD CONSTRAINT "support_ticket_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "support_ticket_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_attachments" ADD CONSTRAINT "support_ticket_attachments_uploader_user_id_fkey" FOREIGN KEY ("uploader_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_disputes" ADD CONSTRAINT "booking_disputes_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_disputes" ADD CONSTRAINT "booking_disputes_raised_by_user_id_fkey" FOREIGN KEY ("raised_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_disputes" ADD CONSTRAINT "booking_disputes_assigned_admin_id_fkey" FOREIGN KEY ("assigned_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_disputes" ADD CONSTRAINT "booking_disputes_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_messages" ADD CONSTRAINT "dispute_messages_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "booking_disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_messages" ADD CONSTRAINT "dispute_messages_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_evidence" ADD CONSTRAINT "dispute_evidence_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "booking_disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_evidence" ADD CONSTRAINT "dispute_evidence_uploader_user_id_fkey" FOREIGN KEY ("uploader_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_status_history" ADD CONSTRAINT "dispute_status_history_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "booking_disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_status_history" ADD CONSTRAINT "dispute_status_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_risk_flags" ADD CONSTRAINT "operational_risk_flags_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_risk_flags" ADD CONSTRAINT "operational_risk_flags_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "parking_listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_risk_flags" ADD CONSTRAINT "operational_risk_flags_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Phase 6 Data Integrity Constraints
ALTER TABLE "customer_reviews" ADD CONSTRAINT "customer_reviews_rating_range_chk" CHECK ("rating" >= 1 AND "rating" <= 5);
ALTER TABLE "owner_verification_documents" ADD CONSTRAINT "owner_docs_file_size_chk" CHECK ("file_size_bytes" > 0);
ALTER TABLE "support_ticket_attachments" ADD CONSTRAINT "support_attachments_file_size_chk" CHECK ("file_size_bytes" > 0);
ALTER TABLE "dispute_evidence" ADD CONSTRAINT "dispute_evidence_file_size_chk" CHECK ("file_size_bytes" > 0);
ALTER TABLE "operational_risk_flags" ADD CONSTRAINT "risk_flags_score_range_chk" CHECK ("score" >= 0 AND "score" <= 100);
