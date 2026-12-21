import { randomUUID } from "node:crypto"
import { tz } from "@date-fns/tz"
import type {
  CommitteeApplication as StoredApplication,
  CommitteeApplicationInterview as StoredInterview,
  CommitteeApplicationInterviewAttendee,
} from "@dotkomonline/db"
import { compareAsc, startOfHour } from "date-fns"
import { z } from "zod"
import { parseOrReport } from "../../invariant"
import type { EncryptionService } from "../encryption/encryption-service"
import {
  CommitteeApplicationSchema,
  CommitteeApplicationGroupSelectionSchema,
  CommitteeApplicationInterviewSchema,
  type CommitteeApplicationInterviewAssignment,
  type CommitteeApplicationUpdate,
} from "./committee-application"

const UTC = { in: tz("UTC") }

const StoredApplicationSchema = z.object({
  id: z.string(),
  applicationPeriodId: z.string(),
  encryptedSubmission: z.string(),
})

const StoredInterviewSchema = z.object({
  id: z.string(),
  groupSelectionId: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  encryptedAssignment: z.string(),
})

const StoredAttendeeSchema = z.object({
  id: z.string(),
  groupSelectionId: z.string(),
  encryptedAttendeeUserId: z.string(),
})

const StoredIntervalSchema = z.object({
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
})

const SubmissionSchema = z.object({
  userId: z.string(),
  aboutMe: z.string(),
  studyYear: z.int().nullable(),
  submittedAt: z.coerce.date(),
  editedAt: z.coerce.date(),
  groupSelections: CommitteeApplicationGroupSelectionSchema.pick({
    id: true,
    applicationGroupId: true,
    rank: true,
  }).array(),
  availabilityBlocks: StoredIntervalSchema.extend({
    id: z.string(),
  }).array(),
})

const AssignmentSchema = StoredIntervalSchema.extend({
  applicationGroupId: z.string(),
  interviewBlockId: z.string(),
})

export type Submission = z.output<typeof SubmissionSchema>

export function prepareSubmission(userId: string, data: CommitteeApplicationUpdate, submittedAt?: Date): Submission {
  const editedAt = new Date()
  const groupSelections = data.groupSelections.map((selection) => ({ ...selection, id: randomUUID() }))
  const availabilityBlocks = data.interviewAvailability.map((interval) => ({ ...interval, id: randomUUID() }))

  return {
    userId,
    aboutMe: data.aboutMe,
    studyYear: data.studyYear,
    submittedAt: submittedAt ?? editedAt,
    editedAt,
    groupSelections,
    availabilityBlocks,
  }
}

export async function encryptSubmission(encryptionService: EncryptionService, submission: Submission) {
  const submittedAtHour = startOfHour(submission.submittedAt, UTC)

  return {
    submittedAtHour,
    applicantLookupToken: encryptionService.createLookupToken("owner", submission.userId),
    encryptedSubmission: await encryptionService.encrypt(SubmissionSchema, submission),
  }
}

export function decryptSubmission(encryptionService: EncryptionService, storedApplication: StoredApplication) {
  const row = parseOrReport(StoredApplicationSchema, storedApplication, { isSensitive: true })

  return encryptionService.decrypt(SubmissionSchema, row.encryptedSubmission)
}

export async function readApplication(encryptionService: EncryptionService, row: StoredApplication) {
  const submission = await decryptSubmission(encryptionService, row)

  return toApplication(row, submission)
}

export function toApplication(row: Pick<StoredApplication, "id" | "applicationPeriodId">, submission: Submission) {
  const timestamps = {
    createdAt: submission.editedAt,
    updatedAt: submission.editedAt,
  }
  const groupSelections = submission.groupSelections.map((selection) => ({
    ...selection,
    ...timestamps,
    applicationId: row.id,
    applicationPeriodId: row.applicationPeriodId,
  }))

  groupSelections.sort((first, second) => {
    if (first.rank === second.rank) {
      return first.id.localeCompare(second.id)
    }

    const firstRank = first.rank ?? Infinity
    const secondRank = second.rank ?? Infinity

    return firstRank - secondRank
  })

  const availabilityBlocks = submission.availabilityBlocks.map((block) => ({
    ...block,
    ...timestamps,
    applicationId: row.id,
  }))

  availabilityBlocks.sort((first, second) => compareAsc(first.startsAt, second.startsAt))

  const application = {
    id: row.id,
    createdAt: submission.submittedAt,
    updatedAt: submission.editedAt,
    applicationPeriodId: row.applicationPeriodId,
    userId: submission.userId,
    aboutMe: submission.aboutMe,
    studyYear: submission.studyYear,
    groupSelections,
    availabilityBlocks,
  }

  return parseOrReport(CommitteeApplicationSchema, application, { isSensitive: true })
}

export async function encryptInterview(
  encryptionService: EncryptionService,
  id: string,
  interview: CommitteeApplicationInterviewAssignment
) {
  const { groupSelectionId, interviewBlockId } = interview
  const slotStartsAt = new Date(interview.startsAt).toISOString()

  return {
    id,
    groupSelectionId,
    encryptedAssignment: await encryptionService.encrypt(AssignmentSchema, interview),
    interviewSlotLookupToken: encryptionService.createLookupToken("slot", interviewBlockId, slotStartsAt),
  }
}

export async function decryptInterview(encryptionService: EncryptionService, storedInterview: StoredInterview) {
  const row = parseOrReport(StoredInterviewSchema, storedInterview, { isSensitive: true })
  const assignment = await encryptionService.decrypt(AssignmentSchema, row.encryptedAssignment)
  const interview = {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    groupSelectionId: row.groupSelectionId,
    ...assignment,
  }

  return parseOrReport(CommitteeApplicationInterviewSchema, interview, { isSensitive: true })
}

export async function encryptAttendee(encryptionService: EncryptionService, groupSelectionId: string, userId: string) {
  const id = encryptionService.createLookupToken("attendee", groupSelectionId, userId)

  return {
    id,
    groupSelectionId,
    encryptedAttendeeUserId: await encryptionService.encrypt(z.string(), userId),
  }
}

export function decryptAttendee(
  encryptionService: EncryptionService,
  storedAttendee: CommitteeApplicationInterviewAttendee
) {
  const row = parseOrReport(StoredAttendeeSchema, storedAttendee, { isSensitive: true })

  return encryptionService.decrypt(z.string(), row.encryptedAttendeeUserId)
}
