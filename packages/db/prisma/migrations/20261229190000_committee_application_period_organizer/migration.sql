-- CreateTable
CREATE TABLE "committee_application_period_organizer" (
    "application_period_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "committee_application_period_organizer_pkey" PRIMARY KEY ("application_period_id","user_id")
);

-- MigrateData
INSERT INTO "committee_application_period_organizer" ("application_period_id", "user_id")
SELECT DISTINCT period.id, organizer_id
FROM "committee_application_period" AS period
CROSS JOIN LATERAL unnest(period.organizer_ids) AS organizer_id
INNER JOIN "ow_user" ON "ow_user"."id" = organizer_id;

-- CreateIndex
CREATE INDEX "committee_application_period_organizer_application_period_i_idx" ON "committee_application_period_organizer"("application_period_id");

-- CreateIndex
CREATE INDEX "committee_application_period_organizer_user_id_idx" ON "committee_application_period_organizer"("user_id");

-- AddForeignKey
ALTER TABLE "committee_application_period_organizer" ADD CONSTRAINT "committee_application_period_organizer_application_period__fkey" FOREIGN KEY ("application_period_id") REFERENCES "committee_application_period"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "committee_application_period_organizer" ADD CONSTRAINT "committee_application_period_organizer_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "ow_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "committee_application_period" DROP COLUMN "organizer_ids";
