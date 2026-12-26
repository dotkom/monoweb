import type {
  CommitteeApplication as StoredApplication,
  CommitteeApplicationPeriod as StoredPeriod,
  DBHandle,
  CommitteeApplicationInterview as StoredInterview,
} from "@dotkomonline/db"
import { z } from "zod"
import { parseOrReport } from "../../invariant"
import {
  getEncryptionService,
  type EncryptionKeyProvider,
  type EncryptionService,
} from "../encryption/encryption-service"
import {
  CommitteeApplicationSchema,
  CommitteeApplicationInterviewSchema,
  type InterviewSlot,
  type CommitteeApplication,
} from "./committee-application"

export const PERIOD_KEY_SELECT = {
  id: true,
  encryptedKey: true,
} as const

const PeriodKeySchema = z.object({
  id: z.string(),
  encryptedKey: z.string(),
})

const StoredInterviewSchema = z.object({
  id: z.string(),
  groupSelectionId: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  encryptedAssignment: z.string(),
})

const StoredIntervalSchema = z.object({
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
})

const SubmissionSchema = CommitteeApplicationSchema.pick({
  userId: true,
  aboutMe: true,
  studyYear: true,
  groupSelections: true,
}).extend({
  availabilityBlocks: StoredIntervalSchema.array(),
})

const AssignmentSchema = StoredIntervalSchema.extend({
  roomOverride: CommitteeApplicationInterviewSchema.shape.roomOverride,
  roomOverrideUrl: CommitteeApplicationInterviewSchema.shape.roomOverrideUrl,
  moveHistory: CommitteeApplicationInterviewSchema.shape.moveHistory,
  applicationGroupId: z.string(),
  interviewBlockId: CommitteeApplicationInterviewSchema.shape.interviewBlockId,
})

export type CommitteeApplicationEncryption = ReturnType<typeof getCommitteeApplicationEncryption>

export function getCommitteeApplicationEncryption(keyProvider: EncryptionKeyProvider) {
  function forPeriod(storedPeriod: Pick<StoredPeriod, "id" | "encryptedKey">) {
    const period = parseOrReport(PeriodKeySchema, storedPeriod, { isSensitive: true })

    return getEncryptionService({
      keyProvider,
      keyContext: period.id,
      encryptedKey: period.encryptedKey,
      namespace: "committee-application",
    })
  }

  async function forPeriodId(handle: DBHandle, periodId: string) {
    const period = await handle.committeeApplicationPeriod.findUniqueOrThrow({
      where: {
        id: periodId,
      },
      select: PERIOD_KEY_SELECT,
    })

    return forPeriod(period)
  }

  async function forGroupSelectionId(handle: DBHandle, groupSelectionId: string) {
    const selection = await handle.committeeApplicationGroupSelection.findUniqueOrThrow({
      where: {
        id: groupSelectionId,
      },
      select: {
        application: {
          select: {
            applicationPeriod: {
              select: PERIOD_KEY_SELECT,
            },
          },
        },
      },
    })

    return forPeriod(selection.application.applicationPeriod)
  }

  return { forPeriod, forPeriodId, forGroupSelectionId }
}

export async function encryptApplication(encryptionService: EncryptionService, application: CommitteeApplication) {
  return {
    applicantLookupToken: encryptionService.createLookupToken("owner", application.userId),
    encryptedSubmission: await encryptionService.encrypt(SubmissionSchema, application),
  }
}

export async function decryptApplication(
  encryptionService: EncryptionService,
  row: StoredApplication
): Promise<CommitteeApplication> {
  const submission = await encryptionService.decrypt(SubmissionSchema, row.encryptedSubmission)
  const application = {
    ...submission,
    id: row.id,
    applicationPeriodId: row.applicationPeriodId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }

  return parseOrReport(CommitteeApplicationSchema, application, { isSensitive: true })
}

export async function encryptInterview(encryptionService: EncryptionService, id: string, interview: InterviewSlot) {
  const { groupSelectionId, interviewBlockId } = interview
  const slotStartsAt = new Date(interview.startsAt).toISOString()

  let interviewSlotLookupToken: string

  if (interview.roomOverride !== undefined) {
    interviewSlotLookupToken = encryptionService.createLookupToken(
      "room",
      interview.applicationGroupId,
      interview.roomOverride.toLowerCase(),
      slotStartsAt
    )
  } else if (interviewBlockId !== null) {
    interviewSlotLookupToken = encryptionService.createLookupToken("slot", interviewBlockId, slotStartsAt)
  } else {
    throw new Error("An interview without a block needs a room")
  }

  return {
    id,
    groupSelectionId,
    encryptedAssignment: await encryptionService.encrypt(AssignmentSchema, interview),
    interviewSlotLookupToken,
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
