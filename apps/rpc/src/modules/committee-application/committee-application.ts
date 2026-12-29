import { tz } from "@date-fns/tz"
import { addDays, compareAsc, format, isBefore, isValid, parseISO, startOfDay } from "date-fns"
import { z } from "zod"

export const COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS = 3

export const COMMITTEE_APPLICATION_APPLICANT_BUFFER_MINUTES = 15

export const COMMITTEE_APPLICATION_TIME_ZONE = "Europe/Oslo"

const NORWEGIAN_TIME_CONTEXT = {
  in: tz(COMMITTEE_APPLICATION_TIME_ZONE),
}

export const CommitteeApplicationInterviewIntervalSchema = z
  .object({
    startsAt: z.date(),
    endsAt: z.date(),
  })
  .refine((interval) => isBefore(interval.startsAt, interval.endsAt), "Interval end must be after its start")

export type CommitteeApplicationInterviewAvailability = z.infer<typeof CommitteeApplicationInterviewIntervalSchema>

export const CommitteeApplicationInterviewDurationSchema = z.enum(["MINUTES_20", "MINUTES_30"])

export type CommitteeApplicationInterviewDuration = z.infer<typeof CommitteeApplicationInterviewDurationSchema>

export const DEFAULT_COMMITTEE_APPLICATION_INTERVIEW_DURATION = CommitteeApplicationInterviewDurationSchema.enum
  .MINUTES_30 satisfies CommitteeApplicationInterviewDuration

export const COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES: Record<CommitteeApplicationInterviewDuration, number> = {
  MINUTES_20: 20,
  MINUTES_30: 30,
}

export const CommitteeApplicationPeriodSchema = z.object({
  id: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  interviewsPublishedAt: z.date().nullable(),
  organizerIds: z.array(z.string()).min(1),
  name: z.string(),
  isDraft: z.boolean(),
  isAcceptingApplications: z.boolean(),
  applicationsOpenAt: z.date(),
  applicationsCloseAt: z.date(),
  interviewsStartDate: z.date(),
  interviewsEndDate: z.date(),
  interviewsStartTime: z.iso.time({
    precision: -1,
  }),
  interviewsEndTime: z.iso.time({
    precision: -1,
  }),
})

export type CommitteeApplicationPeriod = z.infer<typeof CommitteeApplicationPeriodSchema>

export type CommitteeApplicationPeriodId = CommitteeApplicationPeriod["id"]

export type CommitteeApplicationPeriodTarget =
  | { applicationGroupId: string }
  | { applicationPeriodId: string }
  | { applicationId: string }
  | { groupSelectionId: string }
  | { interviewId: string }

export const CommitteeApplicationGroupTypeSchema = z.enum(["EXCLUSIVE", "ADDITIVE"])

export type CommitteeApplicationGroupType = z.infer<typeof CommitteeApplicationGroupTypeSchema>

export const CommitteeApplicationGroupSchema = z.object({
  id: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  applicationPeriodId: z.string(),
  groupId: z.string(),
  type: CommitteeApplicationGroupTypeSchema,
  interviewDuration: CommitteeApplicationInterviewDurationSchema,
  representativeIds: z.array(z.string()),
})

export type CommitteeApplicationGroup = z.infer<typeof CommitteeApplicationGroupSchema>

export type CommitteeApplicationGroupId = CommitteeApplicationGroup["id"]

export const CommitteeApplicationGroupSelectionSchema = z.object({
  id: z.string(),
  applicationGroupId: z.string(),
  rank: z.int().positive().nullable(),
})

export type CommitteeApplicationGroupSelection = z.infer<typeof CommitteeApplicationGroupSelectionSchema>

export type CommitteeApplicationGroupSelectionId = CommitteeApplicationGroupSelection["id"]

export const CommitteeApplicationSchema = z.object({
  id: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  aboutMe: z.string(),
  studyYear: z.int().min(1).max(5).nullable(),
  userId: z.string(),
  applicationPeriodId: z.string(),
  groupSelections: CommitteeApplicationGroupSelectionSchema.array(),
  availabilityBlocks: CommitteeApplicationInterviewIntervalSchema.array(),
})

export type CommitteeApplication = z.infer<typeof CommitteeApplicationSchema>

export type CommitteeApplicationId = CommitteeApplication["id"]

export const CommitteeApplicationInterviewBlockSchema = CommitteeApplicationInterviewIntervalSchema.safeExtend({
  id: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  locationName: z.string(),
  locationUrl: z.string(),
  applicationGroupId: z.string(),
})

export type CommitteeApplicationInterviewBlock = z.infer<typeof CommitteeApplicationInterviewBlockSchema>

export type CommitteeApplicationInterviewBlockId = CommitteeApplicationInterviewBlock["id"]

export const CommitteeApplicationGroupWithInterviewBlocksSchema = CommitteeApplicationGroupSchema.extend({
  interviewBlocks: CommitteeApplicationInterviewBlockSchema.array(),
})

export type CommitteeApplicationGroupWithInterviewBlocks = z.infer<
  typeof CommitteeApplicationGroupWithInterviewBlocksSchema
>

const InterviewSlotSchema = CommitteeApplicationInterviewIntervalSchema.safeExtend({
  groupSelectionId: z.string(),
  applicationGroupId: z.string(),
  interviewBlockId: z.string().nullable(),
  roomOverride: z.string().optional(),
  roomOverrideUrl: z.string().nullable().optional(),
})

export type InterviewSlot = z.infer<typeof InterviewSlotSchema>

export const CommitteeApplicationInterviewAssignmentSchema = InterviewSlotSchema.safeExtend({
  interviewBlockId: z.string(),
})

export type CommitteeApplicationInterviewAssignment = z.infer<typeof CommitteeApplicationInterviewAssignmentSchema>

const InterviewMoveSchema = z.object({
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  locationName: z.string(),
  movedAt: z.coerce.date(),
  movedById: z.string(),
  movedByName: z.string(),
})

export const CommitteeApplicationInterviewSchema = InterviewSlotSchema.safeExtend({
  id: z.string(),
  moveHistory: InterviewMoveSchema.array().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export type CommitteeApplicationInterview = z.infer<typeof CommitteeApplicationInterviewSchema>

export type CommitteeApplicationInterviewId = CommitteeApplicationInterview["id"]

export type CommitteeApplicationInterviewPeriod = Pick<
  CommitteeApplicationPeriod,
  "interviewsStartDate" | "interviewsEndDate" | "interviewsStartTime" | "interviewsEndTime"
>

function startOfNorwegianDate(databaseDate: Date) {
  // Prisma returns DATE columns at midnight UTC. Use that calendar date to find midnight in Oslo.
  const calendarDate = format(databaseDate, "yyyy-MM-dd", { in: tz("UTC") })

  return parseISO(calendarDate, NORWEGIAN_TIME_CONTEXT)
}

export function getInterviewDays(
  applicationPeriod: Pick<CommitteeApplicationInterviewPeriod, "interviewsStartDate" | "interviewsEndDate">
) {
  return {
    startsAt: startOfNorwegianDate(applicationPeriod.interviewsStartDate),
    endsAt: addDays(startOfNorwegianDate(applicationPeriod.interviewsEndDate), 1, NORWEGIAN_TIME_CONTEXT),
  }
}

export function getInterviewWindow(time: Date) {
  const startsAt = startOfDay(time, NORWEGIAN_TIME_CONTEXT)

  return {
    startsAt,
    endsAt: addDays(startsAt, 1, NORWEGIAN_TIME_CONTEXT),
  }
}

export function isInterviewAvailabilityValid(
  availability: CommitteeApplicationInterviewAvailability,
  applicationPeriod: CommitteeApplicationInterviewPeriod
): boolean {
  const { startsAt, endsAt } = availability

  if (!isValid(startsAt) || !isValid(endsAt) || !isBefore(startsAt, endsAt)) {
    return false
  }

  const interviewDays = getInterviewDays(applicationPeriod)
  const isWithinInterviewDays =
    compareAsc(startsAt, interviewDays.startsAt) >= 0 && compareAsc(endsAt, interviewDays.endsAt) <= 0
  const calendarDate = format(startsAt, "yyyy-MM-dd", NORWEGIAN_TIME_CONTEXT)
  const dailyStart = parseISO(`${calendarDate}T${applicationPeriod.interviewsStartTime}`, NORWEGIAN_TIME_CONTEXT)
  const dailyEnd = parseISO(`${calendarDate}T${applicationPeriod.interviewsEndTime}`, NORWEGIAN_TIME_CONTEXT)
  const isWithinInterviewHours = compareAsc(startsAt, dailyStart) >= 0 && compareAsc(endsAt, dailyEnd) <= 0

  return isWithinInterviewDays && isWithinInterviewHours
}

export const CommitteeApplicationGroupConfigurationSchema = CommitteeApplicationGroupSchema.pick({
  groupId: true,
  type: true,
}).extend({
  representativeIds: z.array(z.string().min(1)),
  interviewDuration: CommitteeApplicationInterviewDurationSchema.default(
    DEFAULT_COMMITTEE_APPLICATION_INTERVIEW_DURATION
  ),
})

export type CommitteeApplicationGroupConfiguration = z.infer<typeof CommitteeApplicationGroupConfigurationSchema>

export const CommitteeApplicationPeriodConfigurationSchema = CommitteeApplicationPeriodSchema.pick({
  name: true,
  isDraft: true,
  isAcceptingApplications: true,
  applicationsOpenAt: true,
  applicationsCloseAt: true,
  interviewsStartDate: true,
  interviewsEndDate: true,
  interviewsStartTime: true,
  interviewsEndTime: true,
}).extend({
  name: z.string().trim().min(2),
})

export type CommitteeApplicationPeriodConfiguration = z.infer<typeof CommitteeApplicationPeriodConfigurationSchema>

export const CommitteeApplicationPeriodCreateSchema = z.object({
  organizerIds: z.array(z.string().min(1)).optional(),
  applicationPeriod: CommitteeApplicationPeriodConfigurationSchema,
  groups: CommitteeApplicationGroupConfigurationSchema.array().min(1),
})

export type CommitteeApplicationPeriodCreate = z.infer<typeof CommitteeApplicationPeriodCreateSchema>

export const CommitteeApplicationPeriodUpdateSchema = z.object({
  organizerIds: z.array(z.string().min(1)).optional(),
  applicationPeriod: CommitteeApplicationPeriodConfigurationSchema.partial(),
  groups: CommitteeApplicationGroupConfigurationSchema.array().min(1).optional(),
})

export type CommitteeApplicationPeriodUpdate = z.infer<typeof CommitteeApplicationPeriodUpdateSchema>

export const CommitteeApplicationUpdateSchema = z.object({
  aboutMe: z.string().trim().min(1, "Skriv kort om deg selv."),
  studyYear: z.int().min(1).max(5),
  groupSelections: z
    .array(
      z.object({
        applicationGroupId: z.string().min(1),
        rank: z.int().positive().nullable(),
      })
    )
    .min(1),
  interviewAvailability: CommitteeApplicationInterviewIntervalSchema.array().min(1),
})

export type CommitteeApplicationUpdate = z.infer<typeof CommitteeApplicationUpdateSchema>

export const CommitteeApplicationSubmitSchema = CommitteeApplicationUpdateSchema.extend({
  applicationPeriodId: z.string().min(1),
})

export type CommitteeApplicationSubmit = z.infer<typeof CommitteeApplicationSubmitSchema>

export const CommitteeApplicationInterviewBlockInputSchema = CommitteeApplicationInterviewIntervalSchema.safeExtend({
  id: CommitteeApplicationInterviewBlockSchema.shape.id,
  locationName: z.string().trim(),
  locationUrl: z.string().trim(),
})

export type CommitteeApplicationInterviewBlockInput = z.infer<typeof CommitteeApplicationInterviewBlockInputSchema>

export const CommitteeApplicationInterviewBlocksSetSchema = z.object({
  interviewDuration: CommitteeApplicationInterviewDurationSchema,
  interviewBlocks: CommitteeApplicationInterviewBlockInputSchema.array(),
})

export type CommitteeApplicationInterviewBlocksSet = z.infer<typeof CommitteeApplicationInterviewBlocksSetSchema>

export const CommitteeApplicationInterviewPlacementSchema = CommitteeApplicationInterviewIntervalSchema.safeExtend({
  interviewBlockId: z.string().min(1),
})

export type CommitteeApplicationInterviewPlacement = z.infer<typeof CommitteeApplicationInterviewPlacementSchema>

export const InterviewSlotInputSchema = z.object({
  startsAt: z.date(),
  locationName: z.string().trim().min(1),
  locationUrl: z.string().trim().nullable().optional(),
})

export type InterviewSlotInput = z.infer<typeof InterviewSlotInputSchema>

export const CommitteeApplicationOpenPeriodSchema = CommitteeApplicationPeriodSchema.pick({
  id: true,
  name: true,
  applicationsCloseAt: true,
  interviewsStartDate: true,
  interviewsEndDate: true,
  interviewsStartTime: true,
  interviewsEndTime: true,
}).extend({
  groups: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      type: CommitteeApplicationGroupSchema.shape.type,
      description: z.string(),
      imageUrl: z.string().nullable(),
    })
  ),
})

export type CommitteeApplicationOpenPeriod = z.infer<typeof CommitteeApplicationOpenPeriodSchema>

export const CommitteeApplicationGroupStatusSchema = CommitteeApplicationGroupSchema.extend({
  interviewBlockCount: z.int().nonnegative(),
  interviewBlocksUpdatedAt: z.date().nullable(),
  hasAllValidRooms: z.boolean(),
  interviewMinutes: z.int().nonnegative(),
})

export type CommitteeApplicationGroupStatus = z.infer<typeof CommitteeApplicationGroupStatusSchema>

export const CommitteeApplicationUnmatchedApplicantSchema = z.object({
  groupSelectionId: z.string(),
  applicationId: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  rank: CommitteeApplicationGroupSelectionSchema.shape.rank,
})

export type CommitteeApplicationUnmatchedApplicant = z.infer<typeof CommitteeApplicationUnmatchedApplicantSchema>

export const CommitteeApplicationMatchedInterviewSchema = CommitteeApplicationInterviewIntervalSchema.safeExtend({
  id: z.string(),
  moveHistory: CommitteeApplicationInterviewSchema.shape.moveHistory,
  groupSelectionId: z.string(),
  interviewBlockId: InterviewSlotSchema.shape.interviewBlockId,
  applicationId: z.string(),
  name: z.string(),
  imageUrl: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  rank: CommitteeApplicationGroupSelectionSchema.shape.rank,
  locationName: z.string(),
  locationUrl: z.string().nullable(),
})

export type CommitteeApplicationMatchedInterview = z.infer<typeof CommitteeApplicationMatchedInterviewSchema>

export const CommitteeApplicationGroupMatchingSchema = z.object({
  groupId: z.string(),
  applicationGroupId: z.string(),
  totalApplicants: z.int().nonnegative(),
  matchedApplicants: z.int().nonnegative(),
  matchedInterviews: CommitteeApplicationMatchedInterviewSchema.array(),
  unmatchedApplicants: CommitteeApplicationUnmatchedApplicantSchema.array(),
})

export type CommitteeApplicationGroupMatching = z.infer<typeof CommitteeApplicationGroupMatchingSchema>

export const CommitteeApplicationInterviewScheduleSchema = z.object({
  applicationPeriodId: z.string(),
  interviewsPublishedAt: z.date().nullable(),
  totalWantedInterviews: z.int().nonnegative(),
  matchedInterviews: z.int().nonnegative(),
  groups: CommitteeApplicationGroupMatchingSchema.array(),
})

export type CommitteeApplicationInterviewSchedule = z.infer<typeof CommitteeApplicationInterviewScheduleSchema>

export const CommitteeApplicationApplicantViewSchema = CommitteeApplicationSchema.extend({
  applicationPeriodName: z.string(),
  applicationsCloseAt: z.date(),
  interviewsPublishedAt: z.date().nullable(),
  groups: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      imageUrl: z.string().nullable(),
      pageUrl: z.string(),
      rank: z.int().positive().nullable(),
      interview: CommitteeApplicationInterviewIntervalSchema.safeExtend({
        id: z.string(),
        locationName: z.string(),
        locationUrl: z.string().nullable(),
      }).nullable(),
    })
  ),
})

export type CommitteeApplicationApplicantView = z.infer<typeof CommitteeApplicationApplicantViewSchema>

export const CommitteeApplicationApplicantDetailsSchema = z.object({
  applicationId: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  studyYear: z.int().nullable(),
  aboutMe: z.string(),
  createdAt: z.date(),
  groupSelections: z.array(
    z.object({
      groupSelectionId: CommitteeApplicationGroupSelectionSchema.shape.id,
      applicationGroupId: CommitteeApplicationGroupSchema.shape.id,
      groupId: CommitteeApplicationGroupSchema.shape.groupId,
      rank: CommitteeApplicationGroupSelectionSchema.shape.rank,
      interview: CommitteeApplicationInterviewIntervalSchema.safeExtend({
        locationName: z.string(),
        locationUrl: z.string().nullable(),
      }).nullable(),
    })
  ),
})

export type CommitteeApplicationApplicantDetails = z.infer<typeof CommitteeApplicationApplicantDetailsSchema>

export const PublishedApplicantSchema = CommitteeApplicationApplicantDetailsSchema.pick({
  applicationId: true,
  name: true,
  email: true,
  phone: true,
  studyYear: true,
  aboutMe: true,
  createdAt: true,
}).extend({
  groupSelections: z.array(
    CommitteeApplicationApplicantDetailsSchema.shape.groupSelections.element.pick({
      groupSelectionId: true,
      applicationGroupId: true,
      groupId: true,
      interview: true,
    })
  ),
  alsoAppliedToDotdagene: z.boolean().optional(),
})

const PUBLISHED_SELECTION_FIELDS = {
  applicationId: true,
  groupSelectionId: true,
  name: true,
  email: true,
  phone: true,
} as const

export const PublishedGroupMatchingSchema = CommitteeApplicationGroupMatchingSchema.pick({
  groupId: true,
  applicationGroupId: true,
  totalApplicants: true,
  matchedApplicants: true,
}).extend({
  matchedInterviews: z.array(
    z.object(CommitteeApplicationGroupMatchingSchema.shape.matchedInterviews.element.shape).pick({
      ...PUBLISHED_SELECTION_FIELDS,
      id: true,
      imageUrl: true,
      startsAt: true,
      endsAt: true,
      interviewBlockId: true,
      moveHistory: true,
      locationName: true,
      locationUrl: true,
    })
  ),
  unmatchedApplicants: z.array(
    CommitteeApplicationGroupMatchingSchema.shape.unmatchedApplicants.element.pick(PUBLISHED_SELECTION_FIELDS)
  ),
})

export type PublishedGroupMatching = z.infer<typeof PublishedGroupMatchingSchema>
