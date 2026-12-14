-- DropForeignKey
ALTER TABLE "committee_application" DROP CONSTRAINT "committee_application_user_id_fkey";

-- DropForeignKey
ALTER TABLE "committee_application_group_selection" DROP CONSTRAINT "committee_application_group_selection_application_id_appli_fkey";

-- DropForeignKey
ALTER TABLE "committee_application_group_selection" DROP CONSTRAINT "committee_application_group_selection_application_group_id_fkey";

-- DropForeignKey
ALTER TABLE "committee_application_interview_attendee" DROP CONSTRAINT "committee_application_interview_attendee_user_id_fkey";

-- DropForeignKey
ALTER TABLE "committee_application_availability" DROP CONSTRAINT "committee_application_availability_application_id_fkey";

-- DropForeignKey
ALTER TABLE "committee_application_interview" DROP CONSTRAINT "committee_application_interview_group_selection_id_applica_fkey";

-- DropForeignKey
ALTER TABLE "committee_application_interview" DROP CONSTRAINT "committee_application_interview_interview_block_id_applica_fkey";

-- DropIndex
DROP INDEX "committee_application_application_period_id_idx";

-- DropIndex
DROP INDEX "committee_application_user_id_application_period_id_key";

-- DropIndex
DROP INDEX "committee_application_id_application_period_id_key";

-- DropIndex
DROP INDEX "committee_application_group_selection_application_group_id_idx";

-- DropIndex
DROP INDEX "committee_application_group_selection_application_period_id_idx";

-- DropIndex
DROP INDEX "committee_application_group_selection_application_id_rank_key";

-- DropIndex
DROP INDEX "committee_application_group_selection_application_id_applic_key";

-- DropIndex
DROP INDEX "committee_application_group_selection_id_application_group__key";

-- DropIndex
DROP INDEX "committee_application_interview_attendee_user_id_idx";

-- DropIndex
DROP INDEX "committee_application_interview_application_group_id_idx";

-- DropIndex
DROP INDEX "committee_application_interview_interview_block_id_starts_a_key";

-- DropIndex
DROP INDEX "committee_application_interview_group_selection_id_applicat_key";

-- AlterTable
ALTER TABLE "committee_application_period" ADD COLUMN     "organizer_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "committee_application_group" ADD COLUMN     "published_applications" TEXT;

-- AlterTable
ALTER TABLE "committee_application" DROP COLUMN "about_me",
DROP COLUMN "created_at",
DROP COLUMN "study_year",
DROP COLUMN "updated_at",
DROP COLUMN "user_id",
ADD COLUMN     "owner_lookup" TEXT NOT NULL,
ADD COLUMN     "submission" TEXT NOT NULL,
ADD COLUMN     "submission_hour" TIMESTAMPTZ(3) NOT NULL;

-- AlterTable
ALTER TABLE "committee_application_group_selection" DROP COLUMN "application_group_id",
DROP COLUMN "application_period_id",
DROP COLUMN "created_at",
DROP COLUMN "rank",
DROP COLUMN "updated_at";

-- AlterTable
ALTER TABLE "committee_application_interview_attendee" DROP CONSTRAINT "committee_application_interview_attendee_pkey",
DROP COLUMN "user_id",
ADD COLUMN     "attendee" TEXT NOT NULL,
ADD COLUMN     "id" TEXT NOT NULL,
ADD CONSTRAINT "committee_application_interview_attendee_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "committee_application_interview" DROP COLUMN "application_group_id",
DROP COLUMN "ends_at",
DROP COLUMN "interview_block_id",
DROP COLUMN "starts_at",
ADD COLUMN     "assignment" TEXT NOT NULL,
ADD COLUMN     "slot_lookup" TEXT NOT NULL;

-- DropTable
DROP TABLE "committee_application_availability";

-- CreateIndex
CREATE UNIQUE INDEX "committee_application_application_period_id_owner_lookup_key" ON "committee_application"("application_period_id", "owner_lookup");

-- CreateIndex
CREATE INDEX "committee_application_group_selection_application_id_idx" ON "committee_application_group_selection"("application_id");

-- CreateIndex
CREATE UNIQUE INDEX "committee_application_interview_slot_lookup_key" ON "committee_application_interview"("slot_lookup");

-- AddForeignKey
ALTER TABLE "committee_application_group_selection" ADD CONSTRAINT "committee_application_group_selection_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "committee_application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "committee_application_interview" ADD CONSTRAINT "committee_application_interview_group_selection_id_fkey" FOREIGN KEY ("group_selection_id") REFERENCES "committee_application_group_selection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
