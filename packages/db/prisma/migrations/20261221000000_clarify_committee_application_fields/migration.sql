ALTER TABLE "committee_application_group" RENAME COLUMN "published_applications" TO "encrypted_published_application_ids";
ALTER TABLE "committee_application" RENAME COLUMN "submission_hour" TO "submitted_at_hour";
ALTER TABLE "committee_application" RENAME COLUMN "submission" TO "encrypted_submission";
ALTER TABLE "committee_application" RENAME COLUMN "owner_lookup" TO "applicant_lookup_token";
ALTER TABLE "committee_application_interview_attendee" RENAME COLUMN "attendee" TO "encrypted_attendee_user_id";
ALTER TABLE "committee_application_interview" RENAME COLUMN "assignment" TO "encrypted_assignment";
ALTER TABLE "committee_application_interview" RENAME COLUMN "slot_lookup" TO "interview_slot_lookup_token";

ALTER INDEX "committee_application_application_period_id_owner_lookup_key" RENAME TO "committee_application_period_applicant_lookup_token_key";
ALTER INDEX "committee_application_interview_slot_lookup_key" RENAME TO "committee_application_interview_interview_slot_lookup_token_key";
