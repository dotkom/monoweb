-- CreateTable
CREATE TABLE "committee_application_group_representative" (
    "application_group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "committee_application_group_representative_pkey" PRIMARY KEY ("application_group_id","user_id")
);

-- CreateIndex
CREATE INDEX "committee_application_group_representative_application_grou_idx" ON "committee_application_group_representative"("application_group_id");

-- CreateIndex
CREATE INDEX "committee_application_group_representative_user_id_idx" ON "committee_application_group_representative"("user_id");

-- AddForeignKey
ALTER TABLE "committee_application_group_representative" ADD CONSTRAINT "committee_application_group_representative_application_gro_fkey" FOREIGN KEY ("application_group_id") REFERENCES "committee_application_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "committee_application_group_representative" ADD CONSTRAINT "committee_application_group_representative_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "ow_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
