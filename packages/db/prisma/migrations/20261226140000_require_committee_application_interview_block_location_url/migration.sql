UPDATE "committee_application_interview_block" SET "location_url" = '' WHERE "location_url" IS NULL;

-- AlterTable
ALTER TABLE "committee_application_interview_block" ALTER COLUMN "location_url" SET NOT NULL;
