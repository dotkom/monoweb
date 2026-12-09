import { randomUUID } from "node:crypto"
import type {
  CommitteeApplication as StoredApplication,
  CommitteeApplicationInterview as StoredInterview,
  CommitteeApplicationInterviewAttendee,
  CommitteeApplicationPeriod as StoredPeriod,
  Group,
  User,
  DBHandle,
  Prisma,
} from "@dotkomonline/db"
import { tz } from "@date-fns/tz"
import { compareAsc, compareDesc, format, parseISO, startOfHour } from "date-fns"
import { getCurrentUTC, type Pageable, pageQuery } from "@dotkomonline/utils"
import { z } from "zod"
import { parseOrReport } from "../../invariant"
import {
  getEncryptionService,
  type EncryptionKeyProvider,
  type EncryptionService,
} from "../encryption/encryption-service"
import type { GroupId } from "../group/group"
import type { UserId } from "../user/user"
import {
  type CommitteeApplication,
  type CommitteeApplicationPeriod,
  type CommitteeApplicationGroup,
  type CommitteeApplicationGroupSelection,
  type CommitteeApplicationGroupWithInterviewBlocks,
  type CommitteeApplicationInterview,
  type CommitteeApplicationInterviewBlock,
  CommitteeApplicationSchema,
  CommitteeApplicationGroupSelectionSchema,
  CommitteeApplicationInterviewSchema,
  type CommitteeApplicationPeriodId,
  type CommitteeApplicationPeriodTarget,
  CommitteeApplicationPeriodSchema,
  type CommitteeApplicationPeriodConfiguration,
  CommitteeApplicationPeriodConfigurationSchema,
  type CommitteeApplicationGroupConfiguration,
  type CommitteeApplicationGroupId,
  CommitteeApplicationGroupSchema,
  CommitteeApplicationGroupWithInterviewBlocksSchema,
  type CommitteeApplicationGroupSelectionId,
  type CommitteeApplicationId,
  type CommitteeApplicationSubmit,
  type CommitteeApplicationUpdate,
  type CommitteeApplicationInterviewBlockId,
  type CommitteeApplicationInterviewBlockInput,
  CommitteeApplicationInterviewBlockSchema,
  type CommitteeApplicationInterviewId,
  type CommitteeApplicationInterviewAssignment,
} from "./committee-application"
import {
  type CommitteeApplicationInterviewMatchingInput,
  CommitteeApplicationInterviewMatchingInputSchema,
} from "./matcher/committee-application-interview-matching"

const UTC = { in: tz("UTC") }

// Prisma represents PostgreSQL TIME as a Date based at the Unix epoch in UTC. This turns it into a string in the format
// "HH:mm", which we use in our domain.
const INTERVIEW_TIME_CODEC = z.codec(
  z.date().refine((time) => time.getUTCSeconds() === 0),
  CommitteeApplicationPeriodSchema.shape.interviewsStartTime,
  {
    decode: (time) => format(time, "HH:mm", UTC),
    encode: (time) => parseISO(`1970-01-01T${time}:00Z`),
  }
)

const STORED_INTERVIEW_HOURS = {
  interviewsStartTime: INTERVIEW_TIME_CODEC,
  interviewsEndTime: INTERVIEW_TIME_CODEC,
}

const StoredPeriodSchema = CommitteeApplicationPeriodSchema.extend(STORED_INTERVIEW_HOURS)
const StoredPeriodConfigurationSchema = CommitteeApplicationPeriodConfigurationSchema.extend(STORED_INTERVIEW_HOURS)

const PERIOD_KEY_SELECT = {
  id: true,
  encryptedKey: true,
} as const

const PeriodKeySchema = z.object({
  id: z.string(),
  encryptedKey: z.string(),
})

const StoredApplicationSchema = z.object({
  id: z.string(),
  applicationPeriodId: z.string(),
  submission: z.string(),
})

const StoredInterviewSchema = z.object({
  id: z.string(),
  groupSelectionId: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  assignment: z.string(),
})

const StoredAttendeeSchema = z.object({
  id: z.string(),
  groupSelectionId: z.string(),
  attendee: z.string(),
})

const PublishedGroupSchema = z.object({
  id: z.string(),
  applicationPeriodId: z.string(),
  publishedApplications: z.string().nullable(),
})

const PublishedApplicationIdsSchema = z.string().array()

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

type Submission = z.output<typeof SubmissionSchema>

const APPLICATION_DETAILS_INCLUDE = {
  groupSelections: {
    include: {
      interview: true,
      interviewAttendees: {
        orderBy: {
          createdAt: "asc",
        },
      },
    },
  },
} satisfies Prisma.CommitteeApplicationInclude

type StoredApplicationDetails = Prisma.CommitteeApplicationGetPayload<{ include: typeof APPLICATION_DETAILS_INCLUDE }>

type ApplicationUser = Pick<User, "id" | "name" | "email" | "phone" | "imageUrl">

interface ParticipatingGroup extends CommitteeApplicationGroup {
  group: Group
}

interface SelectionDetails extends CommitteeApplicationGroupSelection {
  applicationGroup: ParticipatingGroup & CommitteeApplicationGroupWithInterviewBlocks
  interview: (CommitteeApplicationInterview & { interviewBlock: CommitteeApplicationInterviewBlock }) | null
  interviewAttendees: { userId: string; user: ApplicationUser }[]
}

interface ApplicationDetails extends CommitteeApplication {
  user: ApplicationUser
  groupSelections: SelectionDetails[]
}

interface GroupMatchingDetails extends ParticipatingGroup, CommitteeApplicationGroupWithInterviewBlocks {
  groupSelections: (SelectionDetails & { application: ApplicationDetails })[]
}

function getPeriodFilter(target: CommitteeApplicationPeriodTarget): Prisma.CommitteeApplicationPeriodWhereInput {
  if ("applicationPeriodId" in target) {
    return {
      id: target.applicationPeriodId,
    }
  }

  if ("applicationGroupId" in target) {
    return {
      groups: {
        some: {
          id: target.applicationGroupId,
        },
      },
    }
  }

  if ("applicationId" in target) {
    return {
      applications: {
        some: {
          id: target.applicationId,
        },
      },
    }
  }

  const selection =
    "groupSelectionId" in target
      ? {
          id: target.groupSelectionId,
        }
      : {
          interview: {
            id: target.interviewId,
          },
        }

  return {
    applications: {
      some: {
        groupSelections: {
          some: selection,
        },
      },
    },
  }
}

export interface CommitteeApplicationRepository {
  createPeriod(
    handle: DBHandle,
    data: CommitteeApplicationPeriodConfiguration & { id?: string },
    organizerIds: string[]
  ): Promise<CommitteeApplicationPeriod>
  deletePeriod(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId): Promise<void>
  findPeriodById(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationPeriod | null>
  findManyPeriods(handle: DBHandle, page: Pageable, organizerId?: UserId): Promise<CommitteeApplicationPeriod[]>
  findOpenPeriod(
    handle: DBHandle,
    currentTime: Date
  ): Promise<(CommitteeApplicationPeriod & { groups: ParticipatingGroup[] }) | null>
  updatePeriod(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    data: Partial<CommitteeApplicationPeriodConfiguration>,
    organizerIds: string[]
  ): Promise<CommitteeApplicationPeriod>
  setInterviewsPublishedAt(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    publishedAt: Date | null
  ): Promise<CommitteeApplicationPeriod>
  findPeriodOrganizerIds(handle: DBHandle, target: CommitteeApplicationPeriodTarget): Promise<UserId[]>

  createGroups(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    groups: CommitteeApplicationGroupConfiguration[]
  ): Promise<void>
  deleteGroups(handle: DBHandle, applicationGroupIds: CommitteeApplicationGroupId[]): Promise<void>
  findApplicationGroupById(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId
  ): Promise<CommitteeApplicationGroup | null>
  findManyGroupsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationGroup[]>
  findManyGroupsWithInterviewBlocksByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationGroupWithInterviewBlocks[]>
  findGroupSelectionById(
    handle: DBHandle,
    groupSelectionId: CommitteeApplicationGroupSelectionId
  ): Promise<CommitteeApplicationGroupSelection | null>
  updateGroup(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId,
    data: CommitteeApplicationGroupConfiguration
  ): Promise<void>
  countGroupSelections(handle: DBHandle, applicationGroupId: CommitteeApplicationGroupId): Promise<number>
  findApplicationGroupIdsWithPublishedInterviews(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    groupIds: GroupId[]
  ): Promise<CommitteeApplicationGroupId[]>

  submitApplication(handle: DBHandle, userId: UserId, data: CommitteeApplicationSubmit): Promise<CommitteeApplication>
  createApplication(
    handle: DBHandle,
    applicationPeriodId: string,
    submission: Submission,
    id?: string
  ): Promise<CommitteeApplication>
  findApplicationById(handle: DBHandle, applicationId: CommitteeApplicationId): Promise<CommitteeApplication | null>
  findManyApplicationsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    page?: Pageable
  ): Promise<CommitteeApplication[]>
  findApplicantView(
    handle: DBHandle,
    userId: UserId,
    applicationPeriodId?: CommitteeApplicationPeriodId
  ): Promise<(ApplicationDetails & { applicationPeriod: CommitteeApplicationPeriod }) | null>
  reassignUser(handle: DBHandle, fromUserId: string, toUserId: string): Promise<void>
  isApplicationPublishedToGroup(handle: DBHandle, applicationId: string, applicationGroupId: string): Promise<boolean>
  findApplicantDetailsById(handle: DBHandle, applicationId: CommitteeApplicationId): Promise<ApplicationDetails | null>
  updateApplication(
    handle: DBHandle,
    applicationId: CommitteeApplicationId,
    applicationPeriodId: CommitteeApplicationPeriodId,
    data: CommitteeApplicationUpdate
  ): Promise<CommitteeApplication>
  findGroupSelection(
    handle: DBHandle,
    applicationId: CommitteeApplicationId,
    applicationGroupId: CommitteeApplicationGroupId
  ): Promise<CommitteeApplicationGroupSelection | null>
  addInterviewAttendee(
    handle: DBHandle,
    groupSelectionId: CommitteeApplicationGroupSelectionId,
    userId: UserId
  ): Promise<void>
  removeInterviewAttendee(
    handle: DBHandle,
    groupSelectionId: CommitteeApplicationGroupSelectionId,
    userId: UserId
  ): Promise<void>

  findInterviewBlockById(
    handle: DBHandle,
    interviewBlockId: CommitteeApplicationInterviewBlockId
  ): Promise<CommitteeApplicationInterviewBlock | null>
  findManyInterviewBlocksByGroupId(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId
  ): Promise<CommitteeApplicationInterviewBlock[]>
  deleteInterviewBlocksExcept(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId,
    retainedBlockIds: string[]
  ): Promise<void>
  upsertInterviewBlock(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId,
    block: CommitteeApplicationInterviewBlockInput
  ): Promise<void>

  createInterview(
    handle: DBHandle,
    data: CommitteeApplicationInterviewAssignment & { id?: string }
  ): Promise<CommitteeApplicationInterview>
  deleteInterview(handle: DBHandle, interviewId: CommitteeApplicationInterviewId): Promise<void>
  findInterviewById(
    handle: DBHandle,
    interviewId: CommitteeApplicationInterviewId
  ): Promise<CommitteeApplicationInterview | null>
  updateInterview(
    handle: DBHandle,
    interviewId: CommitteeApplicationInterviewId,
    data: CommitteeApplicationInterviewAssignment
  ): Promise<CommitteeApplicationInterview>
  findManyInterviewsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationInterview[]>
  findManyGroupMatchingsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    applicationGroupIds?: CommitteeApplicationGroupId[]
  ): Promise<GroupMatchingDetails[]>
  findInterviewMatchingInput(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationInterviewMatchingInput | null>
  replaceInterviews(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    interviews: CommitteeApplicationInterviewAssignment[]
  ): Promise<void>
}

export function getCommitteeApplicationRepository(keyProvider: EncryptionKeyProvider): CommitteeApplicationRepository {
  function getPeriodEncryptionService(storedPeriod: Pick<StoredPeriod, "id" | "encryptedKey">) {
    const period = parseOrReport(PeriodKeySchema, storedPeriod, { isSensitive: true })

    return getEncryptionService({
      keyProvider,
      keyContext: period.id,
      encryptedKey: period.encryptedKey,
      namespace: "committee-application",
    })
  }

  async function getEncryptionServiceByPeriodId(handle: DBHandle, periodId: string) {
    const period = await handle.committeeApplicationPeriod.findUniqueOrThrow({
      where: {
        id: periodId,
      },
      select: PERIOD_KEY_SELECT,
    })

    return getPeriodEncryptionService(period)
  }

  async function getEncryptionServiceByGroupSelectionId(handle: DBHandle, groupSelectionId: string) {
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

    return getPeriodEncryptionService(selection.application.applicationPeriod)
  }

  return {
    async createPeriod(handle, data, organizerIds) {
      const id = data.id ?? randomUUID()
      const encryptedKey = await keyProvider.createEncryptedKey(id)

      const storedApplicationPeriod = await handle.committeeApplicationPeriod.create({
        data: {
          ...StoredPeriodConfigurationSchema.encode(data),
          id,
          encryptedKey,
          organizerIds,
        },
      })

      return parseOrReport(StoredPeriodSchema, storedApplicationPeriod)
    },

    async deletePeriod(handle, applicationPeriodId) {
      await handle.committeeApplicationPeriod.delete({
        where: {
          id: applicationPeriodId,
        },
      })
    },

    async findPeriodById(handle, applicationPeriodId) {
      const storedApplicationPeriod = await handle.committeeApplicationPeriod.findUnique({
        where: {
          id: applicationPeriodId,
        },
      })

      return parseOrReport(StoredPeriodSchema.nullable(), storedApplicationPeriod)
    },

    async findManyPeriods(handle, page, organizerId) {
      const where = organizerId === undefined ? {} : { organizerIds: { has: organizerId } }

      const storedApplicationPeriods = await handle.committeeApplicationPeriod.findMany({
        where,
        ...pageQuery(page),
        orderBy: [
          {
            applicationsOpenAt: "desc",
          },
          {
            id: "asc",
          },
        ],
      })

      return parseOrReport(StoredPeriodSchema.array(), storedApplicationPeriods)
    },

    async findOpenPeriod(handle, currentTime) {
      const applicationPeriod = await handle.committeeApplicationPeriod.findFirst({
        where: {
          isDraft: false,
          isAcceptingApplications: true,
          applicationsOpenAt: {
            lte: currentTime,
          },
          applicationsCloseAt: {
            gt: currentTime,
          },
        },
        orderBy: [
          {
            applicationsOpenAt: "desc",
          },
          {
            id: "asc",
          },
        ],
        include: {
          groups: {
            omit: {
              publishedApplications: true,
            },
            orderBy: [
              {
                group: {
                  name: "asc",
                },
              },
              {
                id: "asc",
              },
            ],
            include: {
              group: true,
            },
          },
        },
      })

      if (applicationPeriod === null) {
        return null
      }

      const period = parseOrReport(StoredPeriodSchema, applicationPeriod)

      return {
        ...period,
        groups: applicationPeriod.groups,
      }
    },

    async updatePeriod(handle, applicationPeriodId, data, organizerIds) {
      const storedApplicationPeriod = await handle.committeeApplicationPeriod.update({
        where: {
          id: applicationPeriodId,
        },
        data: {
          ...StoredPeriodConfigurationSchema.partial().encode(data),
          organizerIds,
        },
      })

      return parseOrReport(StoredPeriodSchema, storedApplicationPeriod)
    },

    async setInterviewsPublishedAt(handle, applicationPeriodId, publishedAt) {
      if (publishedAt === null) {
        await handle.committeeApplicationGroup.updateMany({
          where: {
            applicationPeriodId,
          },
          data: {
            publishedApplications: null,
          },
        })
      } else {
        const encryptionService = await getEncryptionServiceByPeriodId(handle, applicationPeriodId)

        await publishApplicationLists(handle, applicationPeriodId, encryptionService)
      }

      const data = await handle.committeeApplicationPeriod.update({
        where: {
          id: applicationPeriodId,
        },
        data: {
          interviewsPublishedAt: publishedAt,
        },
      })

      return parseOrReport(StoredPeriodSchema, data)
    },

    async findPeriodOrganizerIds(handle, target) {
      const period = await handle.committeeApplicationPeriod.findFirst({
        where: getPeriodFilter(target),
        select: {
          organizerIds: true,
        },
      })

      return period?.organizerIds ?? []
    },

    async createGroups(handle, applicationPeriodId, groups) {
      const participations = groups.map((group) => ({
        ...group,
        applicationPeriodId,
      }))

      await handle.committeeApplicationGroup.createMany({
        data: participations,
      })
    },

    async deleteGroups(handle, applicationGroupIds) {
      await handle.committeeApplicationGroup.deleteMany({
        where: {
          id: {
            in: applicationGroupIds,
          },
        },
      })
    },

    async findApplicationGroupById(handle, applicationGroupId) {
      const storedApplicationGroup = await handle.committeeApplicationGroup.findUnique({
        where: {
          id: applicationGroupId,
        },
      })

      return parseOrReport(CommitteeApplicationGroupSchema.nullable(), storedApplicationGroup)
    },

    async findManyGroupsByPeriodId(handle, applicationPeriodId) {
      const applicationGroups = await handle.committeeApplicationGroup.findMany({
        where: {
          applicationPeriodId,
        },
        orderBy: {
          groupId: "asc",
        },
      })

      return parseOrReport(CommitteeApplicationGroupSchema.array(), applicationGroups)
    },

    async findManyGroupsWithInterviewBlocksByPeriodId(handle, applicationPeriodId) {
      const applicationGroups = await handle.committeeApplicationGroup.findMany({
        where: {
          applicationPeriodId,
        },
        orderBy: {
          groupId: "asc",
        },
        include: {
          interviewBlocks: {
            orderBy: {
              updatedAt: "desc",
            },
          },
        },
      })

      return parseOrReport(CommitteeApplicationGroupWithInterviewBlocksSchema.array(), applicationGroups)
    },

    async findGroupSelectionById(handle, groupSelectionId) {
      const selection = await handle.committeeApplicationGroupSelection.findUnique({
        where: {
          id: groupSelectionId,
        },
        include: {
          application: {
            include: {
              applicationPeriod: {
                select: PERIOD_KEY_SELECT,
              },
            },
          },
        },
      })

      if (selection === null) {
        return null
      }

      const encryptionService = await getPeriodEncryptionService(selection.application.applicationPeriod)
      const application = await readApplication(encryptionService, selection.application)

      return application.groupSelections.find((item) => item.id === groupSelectionId) ?? null
    },

    async updateGroup(handle, applicationGroupId, data) {
      await handle.committeeApplicationGroup.update({
        where: {
          id: applicationGroupId,
        },
        data,
      })
    },

    async countGroupSelections(handle, applicationGroupId) {
      const group = await handle.committeeApplicationGroup.findUniqueOrThrow({
        where: {
          id: applicationGroupId,
        },
      })
      const applications = await this.findManyApplicationsByPeriodId(handle, group.applicationPeriodId)

      const selectedApplications = applications.filter((application) =>
        application.groupSelections.some((selection) => selection.applicationGroupId === applicationGroupId)
      )

      return selectedApplications.length
    },

    async findApplicationGroupIdsWithPublishedInterviews(handle, applicationPeriodId, groupIds) {
      const groups = await handle.committeeApplicationGroup.findMany({
        where: {
          applicationPeriodId,
          groupId: {
            in: groupIds,
          },
          applicationPeriod: {
            interviewsPublishedAt: {
              not: null,
            },
          },
        },
        select: {
          id: true,
        },
      })

      return groups.map((group) => group.id)
    },

    async submitApplication(handle, userId, data) {
      const submission = prepareSubmission(userId, data)

      return this.createApplication(handle, data.applicationPeriodId, submission)
    },

    async createApplication(handle, applicationPeriodId, submission, id = randomUUID()) {
      const encryptionService = await getEncryptionServiceByPeriodId(handle, applicationPeriodId)
      const encryptedSubmission = await encryptSubmission(encryptionService, submission)
      const groupSelections = submission.groupSelections.map(({ id }) => ({ id }))

      const row = await handle.committeeApplication.create({
        data: {
          id,
          applicationPeriodId,
          ...encryptedSubmission,
          groupSelections: {
            createMany: {
              data: groupSelections,
            },
          },
        },
        select: {
          id: true,
          applicationPeriodId: true,
        },
      })

      return toApplication(row, submission)
    },

    async findApplicationById(handle, applicationId) {
      const row = await handle.committeeApplication.findUnique({
        where: {
          id: applicationId,
        },
        include: {
          applicationPeriod: {
            select: PERIOD_KEY_SELECT,
          },
        },
      })

      if (row === null) {
        return null
      }

      const encryptionService = await getPeriodEncryptionService(row.applicationPeriod)

      return readApplication(encryptionService, row)
    },

    async findManyApplicationsByPeriodId(handle, applicationPeriodId, page) {
      const rows = await handle.committeeApplication.findMany({
        where: {
          applicationPeriodId,
        },
      })

      if (rows.length === 0) {
        return []
      }

      const encryptionService = await getEncryptionServiceByPeriodId(handle, applicationPeriodId)
      const pendingApplications = rows.map((row) => readApplication(encryptionService, row))
      const applications = await Promise.all(pendingApplications)

      applications.sort((first, second) => {
        const dateOrder = compareDesc(first.createdAt, second.createdAt)

        if (dateOrder === 0) {
          return first.id.localeCompare(second.id)
        }

        return dateOrder
      })

      return paginateApplications(applications, page)
    },

    async findApplicantView(handle, userId, applicationPeriodId) {
      const periods = await handle.committeeApplicationPeriod.findMany({
        where: {
          id: applicationPeriodId,
          isDraft: false,
          applications: {
            some: {},
          },
        },
        orderBy: [
          {
            applicationsOpenAt: "desc",
          },
          {
            id: "asc",
          },
        ],
      })

      for (const period of periods) {
        const encryptionService = await getPeriodEncryptionService(period)
        const row = await handle.committeeApplication.findUnique({
          where: applicationOwnerWhere(period.id, encryptionService, userId),
          include: APPLICATION_DETAILS_INCLUDE,
        })

        if (row !== null) {
          const { applications } = await getApplicationDetails(handle, period.id, encryptionService, [row])
          const applicationPeriod = parseOrReport(StoredPeriodSchema, period, { isSensitive: true })

          return {
            ...applications[0],
            applicationPeriod,
          }
        }
      }

      return null
    },

    async reassignUser(handle, fromUserId, toUserId) {
      const periods = await handle.committeeApplicationPeriod.findMany({
        where: {
          OR: [
            {
              organizerIds: {
                has: fromUserId,
              },
            },
            {
              applications: {
                some: {},
              },
            },
          ],
        },
      })

      for (const period of periods) {
        if (period.organizerIds.includes(fromUserId)) {
          const organizers = period.organizerIds.map((id) => (id === fromUserId ? toUserId : id))
          const organizerIds = [...new Set(organizers)]

          await handle.committeeApplicationPeriod.update({
            where: {
              id: period.id,
            },
            data: {
              organizerIds,
            },
          })
        }

        const encryptionService = await getPeriodEncryptionService(period)
        const isSchedulePublished = period.interviewsPublishedAt !== null

        await reassignSubmission(handle, period.id, encryptionService, fromUserId, toUserId, isSchedulePublished)
        await reassignInterviewAttendees(handle, period.id, encryptionService, fromUserId, toUserId)
      }
    },

    async isApplicationPublishedToGroup(handle, applicationId, applicationGroupId) {
      const storedGroup = await handle.committeeApplicationGroup.findFirst({
        where: {
          id: applicationGroupId,
          applicationPeriod: {
            interviewsPublishedAt: {
              not: null,
            },
          },
        },
        select: {
          id: true,
          applicationPeriodId: true,
          publishedApplications: true,
        },
      })

      const group = parseOrReport(PublishedGroupSchema.nullable(), storedGroup, { isSensitive: true })

      if (group === null || group.publishedApplications === null) {
        return false
      }

      const encryptionService = await getEncryptionServiceByPeriodId(handle, group.applicationPeriodId)
      const applicationIds = await encryptionService.decrypt(PublishedApplicationIdsSchema, group.publishedApplications)

      return applicationIds.includes(applicationId)
    },

    async findApplicantDetailsById(handle, applicationId) {
      const row = await handle.committeeApplication.findUnique({
        where: {
          id: applicationId,
        },
        include: {
          ...APPLICATION_DETAILS_INCLUDE,
          applicationPeriod: {
            select: PERIOD_KEY_SELECT,
          },
        },
      })

      if (row === null) {
        return null
      }

      const encryptionService = await getPeriodEncryptionService(row.applicationPeriod)
      const { applications } = await getApplicationDetails(handle, row.applicationPeriodId, encryptionService, [row])

      return applications[0]
    },

    async updateApplication(handle, applicationId, applicationPeriodId, data) {
      const encryptionService = await getEncryptionServiceByPeriodId(handle, applicationPeriodId)
      const existing = await handle.committeeApplication.findUniqueOrThrow({
        where: {
          id: applicationId,
          applicationPeriodId,
        },
      })

      const { userId, submittedAt } = await decryptSubmission(encryptionService, existing)
      const submission = prepareSubmission(userId, data, submittedAt)

      const encryptedSubmission = await encryptSubmission(encryptionService, submission)
      const groupSelections = submission.groupSelections.map(({ id }) => ({ id }))

      const row = await handle.committeeApplication.update({
        where: {
          id: applicationId,
          applicationPeriodId,
        },
        data: {
          ...encryptedSubmission,
          groupSelections: {
            deleteMany: {},
            createMany: {
              data: groupSelections,
            },
          },
        },
        select: {
          id: true,
          applicationPeriodId: true,
        },
      })

      return toApplication(row, submission)
    },

    async findGroupSelection(handle, applicationId, applicationGroupId) {
      const application = await this.findApplicationById(handle, applicationId)

      return (
        application?.groupSelections.find((selection) => selection.applicationGroupId === applicationGroupId) ?? null
      )
    },

    async addInterviewAttendee(handle, groupSelectionId, userId) {
      const encryptionService = await getEncryptionServiceByGroupSelectionId(handle, groupSelectionId)
      const attendee = await encryptAttendee(encryptionService, groupSelectionId, userId)

      await handle.committeeApplicationInterviewAttendee.upsert({
        where: {
          id: attendee.id,
        },
        create: attendee,
        update: {},
      })
    },

    async removeInterviewAttendee(handle, groupSelectionId, userId) {
      const encryptionService = await getEncryptionServiceByGroupSelectionId(handle, groupSelectionId)
      const attendeeId = encryptionService.createLookupToken("attendee", groupSelectionId, userId)

      await handle.committeeApplicationInterviewAttendee.deleteMany({
        where: {
          id: attendeeId,
        },
      })
    },

    async findInterviewBlockById(handle, interviewBlockId) {
      const storedInterviewBlock = await handle.committeeApplicationInterviewBlock.findUnique({
        where: {
          id: interviewBlockId,
        },
      })

      return parseOrReport(CommitteeApplicationInterviewBlockSchema.nullable(), storedInterviewBlock)
    },

    async findManyInterviewBlocksByGroupId(handle, applicationGroupId) {
      const storedInterviewBlocks = await handle.committeeApplicationInterviewBlock.findMany({
        where: {
          applicationGroupId,
        },
        orderBy: [
          {
            startsAt: "asc",
          },
          {
            id: "asc",
          },
        ],
      })

      return parseOrReport(CommitteeApplicationInterviewBlockSchema.array(), storedInterviewBlocks)
    },

    async deleteInterviewBlocksExcept(handle, applicationGroupId, retainedBlockIds) {
      await handle.committeeApplicationInterviewBlock.deleteMany({
        where: {
          applicationGroupId,
          id: {
            notIn: retainedBlockIds,
          },
        },
      })
    },

    async upsertInterviewBlock(handle, applicationGroupId, block) {
      const { id: interviewBlockId, ...configuration } = block

      await handle.committeeApplicationInterviewBlock.upsert({
        where: {
          id: interviewBlockId,
        },
        create: {
          id: interviewBlockId,
          applicationGroupId,
          ...configuration,
        },
        update: configuration,
      })
    },

    async createInterview(handle, data) {
      const id = data.id ?? randomUUID()
      const encryptionService = await getEncryptionServiceByGroupSelectionId(handle, data.groupSelectionId)
      const assignment = await encryptInterview(encryptionService, id, data)

      const row = await handle.committeeApplicationInterview.create({
        data: assignment,
        select: {
          id: true,
          createdAt: true,
          updatedAt: true,
        },
      })

      const interview = { ...data, ...row }

      return parseOrReport(CommitteeApplicationInterviewSchema, interview, { isSensitive: true })
    },

    async deleteInterview(handle, interviewId) {
      await handle.committeeApplicationInterview.delete({
        where: {
          id: interviewId,
        },
      })
    },

    async findInterviewById(handle, interviewId) {
      const storedInterview = await handle.committeeApplicationInterview.findUnique({
        where: {
          id: interviewId,
        },
      })

      if (storedInterview === null) {
        return null
      }

      const encryptionService = await getEncryptionServiceByGroupSelectionId(handle, storedInterview.groupSelectionId)

      return decryptInterview(encryptionService, storedInterview)
    },

    async updateInterview(handle, interviewId, data) {
      const encryptionService = await getEncryptionServiceByGroupSelectionId(handle, data.groupSelectionId)

      const assignment = await encryptInterview(encryptionService, interviewId, data)

      const row = await handle.committeeApplicationInterview.update({
        where: {
          id: interviewId,
          groupSelectionId: data.groupSelectionId,
        },
        data: assignment,
        select: {
          id: true,
          createdAt: true,
          updatedAt: true,
        },
      })

      const interview = { ...data, ...row }

      return parseOrReport(CommitteeApplicationInterviewSchema, interview, { isSensitive: true })
    },

    async findManyInterviewsByPeriodId(handle, applicationPeriodId) {
      const rows = await handle.committeeApplicationInterview.findMany({
        where: {
          groupSelection: {
            application: {
              applicationPeriodId,
            },
          },
        },
      })

      const encryptionService = await getEncryptionServiceByPeriodId(handle, applicationPeriodId)

      const pendingInterviews = rows.map((row) => decryptInterview(encryptionService, row))
      const interviews = await Promise.all(pendingInterviews)

      return interviews.sort((first, second) => {
        const dateOrder = compareAsc(first.startsAt, second.startsAt)

        if (dateOrder === 0) {
          return first.id.localeCompare(second.id)
        }

        return dateOrder
      })
    },

    async findManyGroupMatchingsByPeriodId(handle, applicationPeriodId, applicationGroupIds) {
      const encryptionService = await getEncryptionServiceByPeriodId(handle, applicationPeriodId)
      const applicationIds =
        applicationGroupIds === undefined
          ? undefined
          : await findPublishedApplicationIds(handle, applicationPeriodId, encryptionService, applicationGroupIds)

      const rows = await handle.committeeApplication.findMany({
        where: {
          applicationPeriodId,
          id: {
            in: applicationIds,
          },
        },
        include: APPLICATION_DETAILS_INCLUDE,
      })

      const { applications, groups } = await getApplicationDetails(handle, applicationPeriodId, encryptionService, rows)

      const selections = applications.flatMap((application) =>
        application.groupSelections.map((selection) => ({
          ...selection,
          application,
        }))
      )
      const selectionsByGroup = Map.groupBy(selections, (selection) => selection.applicationGroupId)
      const visibleGroups = groups.filter(
        (group) => applicationGroupIds === undefined || applicationGroupIds.includes(group.id)
      )

      return visibleGroups.map((group) => ({
        ...group,
        groupSelections: selectionsByGroup.get(group.id) ?? [],
      }))
    },

    async findInterviewMatchingInput(handle, applicationPeriodId) {
      const period = await handle.committeeApplicationPeriod.findUnique({
        where: {
          id: applicationPeriodId,
        },
        select: {
          ...PERIOD_KEY_SELECT,
          applications: true,
          groups: {
            select: {
              id: true,
              interviewDuration: true,
              interviewBlocks: {
                select: {
                  id: true,
                  applicationGroupId: true,
                  startsAt: true,
                  endsAt: true,
                  locationName: true,
                },
              },
            },
          },
        },
      })

      if (period === null) {
        return null
      }

      const encryptionService = await getPeriodEncryptionService(period)

      const pendingApplications = period.applications.map((row) => readApplication(encryptionService, row))
      const applications = await Promise.all(pendingApplications)

      const matchingInput = {
        publicationReferenceTime: getCurrentUTC(),
        applications: applications.map(({ id }) => ({ id })),
        groups: period.groups,
        groupSelections: applications.flatMap((application) => application.groupSelections),
        availabilityBlocks: applications.flatMap((application) => application.availabilityBlocks),
        interviewBlocks: period.groups.flatMap((group) => group.interviewBlocks),
      }

      return parseOrReport(CommitteeApplicationInterviewMatchingInputSchema, matchingInput, { isSensitive: true })
    },

    async replaceInterviews(handle, applicationPeriodId, interviews) {
      await handle.committeeApplicationInterview.deleteMany({
        where: {
          groupSelection: {
            application: {
              applicationPeriodId,
            },
          },
        },
      })

      if (interviews.length > 0) {
        const encryptionService = await getEncryptionServiceByPeriodId(handle, applicationPeriodId)
        const pendingAssignments = interviews.map((interview) =>
          encryptInterview(encryptionService, randomUUID(), interview)
        )
        const assignments = await Promise.all(pendingAssignments)

        await handle.committeeApplicationInterview.createMany({
          data: assignments,
        })
      }
    },
  }
}

function prepareSubmission(userId: string, data: CommitteeApplicationUpdate, submittedAt?: Date): Submission {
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

async function encryptSubmission(encryptionService: EncryptionService, submission: Submission) {
  const submissionHour = startOfHour(submission.submittedAt, UTC)

  return {
    submissionHour,
    ownerLookup: encryptionService.createLookupToken("owner", submission.userId),
    submission: await encryptionService.encrypt(SubmissionSchema, submission),
  }
}

function decryptSubmission(encryptionService: EncryptionService, storedApplication: StoredApplication) {
  const row = parseOrReport(StoredApplicationSchema, storedApplication, { isSensitive: true })

  return encryptionService.decrypt(SubmissionSchema, row.submission)
}

function paginateApplications(applications: CommitteeApplication[], page?: Pageable) {
  if (page === undefined) {
    return applications
  }

  const cursorIndex = applications.findIndex((application) => application.id === page.cursor)

  if (page.cursor !== undefined && cursorIndex === -1) {
    return []
  }

  if (page.take < 0) {
    const end = page.cursor === undefined ? applications.length : cursorIndex

    return applications.slice(Math.max(0, end + page.take), end)
  }

  const start = cursorIndex + 1

  return applications.slice(start, start + page.take)
}

async function readApplication(encryptionService: EncryptionService, row: StoredApplication) {
  const submission = await decryptSubmission(encryptionService, row)

  return toApplication(row, submission)
}

function toApplication(row: Pick<StoredApplication, "id" | "applicationPeriodId">, submission: Submission) {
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

async function encryptInterview(
  encryptionService: EncryptionService,
  id: string,
  interview: CommitteeApplicationInterviewAssignment
) {
  const { groupSelectionId, interviewBlockId } = interview
  const slotStartsAt = new Date(interview.startsAt).toISOString()

  return {
    id,
    groupSelectionId,
    assignment: await encryptionService.encrypt(AssignmentSchema, interview),
    slotLookup: encryptionService.createLookupToken("slot", interviewBlockId, slotStartsAt),
  }
}

async function decryptInterview(encryptionService: EncryptionService, storedInterview: StoredInterview) {
  const row = parseOrReport(StoredInterviewSchema, storedInterview, { isSensitive: true })
  const assignment = await encryptionService.decrypt(AssignmentSchema, row.assignment)
  const interview = {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    groupSelectionId: row.groupSelectionId,
    ...assignment,
  }

  return parseOrReport(CommitteeApplicationInterviewSchema, interview, { isSensitive: true })
}

async function encryptAttendee(encryptionService: EncryptionService, groupSelectionId: string, userId: string) {
  const id = encryptionService.createLookupToken("attendee", groupSelectionId, userId)

  return {
    id,
    groupSelectionId,
    attendee: await encryptionService.encrypt(z.string(), userId),
  }
}

function decryptAttendee(encryptionService: EncryptionService, storedAttendee: CommitteeApplicationInterviewAttendee) {
  const row = parseOrReport(StoredAttendeeSchema, storedAttendee, { isSensitive: true })

  return encryptionService.decrypt(z.string(), row.attendee)
}

function requireById<T>(items: Map<string, T>, id: string) {
  const item = items.get(id)

  if (item === undefined) {
    throw new Error("A committee application references a missing item")
  }

  return item
}

async function readApplicationWithInterviews(encryptionService: EncryptionService, row: StoredApplicationDetails) {
  const application = await readApplication(encryptionService, row)
  const selectionsById = new Map(row.groupSelections.map((selection) => [selection.id, selection]))

  const pendingSelections = application.groupSelections.map(async (selection) => {
    const stored = requireById(selectionsById, selection.id)
    const interview = stored.interview === null ? null : await decryptInterview(encryptionService, stored.interview)

    const pendingAttendees = stored.interviewAttendees.map((attendee) => decryptAttendee(encryptionService, attendee))
    const attendeeIds = await Promise.all(pendingAttendees)

    return {
      ...selection,
      interview,
      attendeeIds,
    }
  })

  const groupSelections = await Promise.all(pendingSelections)

  return { ...application, groupSelections }
}

async function getApplicationDetails(
  handle: DBHandle,
  applicationPeriodId: CommitteeApplicationPeriodId,
  encryptionService: EncryptionService,
  rows: StoredApplicationDetails[]
) {
  const pendingApplications = rows.map((row) => readApplicationWithInterviews(encryptionService, row))
  const applications = await Promise.all(pendingApplications)

  const applicantIds = applications.map((application) => application.userId)
  const selections = applications.flatMap((application) => application.groupSelections)
  const attendeeIds = selections.flatMap((selection) => selection.attendeeIds)
  const userIds = new Set([...applicantIds, ...attendeeIds])

  const usersQuery = handle.user.findMany({
    where: {
      id: {
        in: [...userIds],
      },
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      imageUrl: true,
    },
  })

  const groupsQuery = handle.committeeApplicationGroup.findMany({
    omit: {
      publishedApplications: true,
    },
    where: {
      applicationPeriodId,
    },
    include: {
      group: true,
      interviewBlocks: true,
    },
    orderBy: {
      groupId: "asc",
    },
  })

  const [users, groups] = await Promise.all([usersQuery, groupsQuery])
  const usersById = new Map(users.map((user) => [user.id, user]))
  const groupsById = new Map(groups.map((group) => [group.id, group]))
  const interviewBlocks = groups.flatMap((group) => group.interviewBlocks)
  const blocksById = new Map(interviewBlocks.map((block) => [block.id, block]))

  const details = applications.map((application) => {
    const groupSelections = application.groupSelections.map((selection) => {
      const applicationGroup = requireById(groupsById, selection.applicationGroupId)
      const interview =
        selection.interview === null
          ? null
          : {
              ...selection.interview,
              interviewBlock: requireById(blocksById, selection.interview.interviewBlockId),
            }
      const interviewAttendees = selection.attendeeIds.map((userId) => ({
        userId,
        user: requireById(usersById, userId),
      }))

      return {
        ...selection,
        applicationGroup,
        interview,
        interviewAttendees,
      }
    })

    const user = requireById(usersById, application.userId)

    return {
      ...application,
      user,
      groupSelections,
    }
  })

  return { applications: details, groups }
}

async function findPublishedApplicationIds(
  handle: DBHandle,
  applicationPeriodId: CommitteeApplicationPeriodId,
  encryptionService: EncryptionService,
  applicationGroupIds: CommitteeApplicationGroupId[]
) {
  const storedGroups = await handle.committeeApplicationGroup.findMany({
    where: {
      applicationPeriodId,
      id: {
        in: applicationGroupIds,
      },
      applicationPeriod: {
        interviewsPublishedAt: {
          not: null,
        },
      },
    },
  })

  const publishedGroups = parseOrReport(PublishedGroupSchema.array(), storedGroups, { isSensitive: true })

  const pendingLists = publishedGroups.map((group) => {
    if (group.publishedApplications === null) {
      return []
    }

    return encryptionService.decrypt(PublishedApplicationIdsSchema, group.publishedApplications)
  })

  const lists = await Promise.all(pendingLists)

  return [...new Set(lists.flat())]
}

async function publishApplicationLists(
  handle: DBHandle,
  applicationPeriodId: CommitteeApplicationPeriodId,
  encryptionService: EncryptionService
) {
  const rows = await handle.committeeApplication.findMany({
    where: {
      applicationPeriodId,
    },
  })
  const groups = await handle.committeeApplicationGroup.findMany({
    where: {
      applicationPeriodId,
    },
    select: {
      id: true,
    },
  })
  const applicationIdsByGroup = new Map<string, string[]>(groups.map((group) => [group.id, []]))

  for (const row of rows) {
    const submission = await decryptSubmission(encryptionService, row)

    for (const selection of submission.groupSelections) {
      const applicationIds = applicationIdsByGroup.get(selection.applicationGroupId)

      if (applicationIds === undefined) {
        throw new Error("The selected committee does not belong to this period")
      }

      applicationIds.push(row.id)
    }
  }

  for (const [id, applicationIds] of applicationIdsByGroup) {
    const publishedApplications = await encryptionService.encrypt(PublishedApplicationIdsSchema, applicationIds)

    await handle.committeeApplicationGroup.update({
      where: {
        id,
      },
      data: {
        publishedApplications,
      },
    })
  }
}

function applicationOwnerWhere(
  applicationPeriodId: CommitteeApplicationPeriodId,
  encryptionService: EncryptionService,
  userId: string
) {
  return {
    applicationPeriodId_ownerLookup: {
      applicationPeriodId,
      ownerLookup: encryptionService.createLookupToken("owner", userId),
    },
  }
}

async function reassignSubmission(
  handle: DBHandle,
  applicationPeriodId: CommitteeApplicationPeriodId,
  encryptionService: EncryptionService,
  fromUserId: string,
  toUserId: string,
  isSchedulePublished: boolean
) {
  const application = await handle.committeeApplication.findUnique({
    where: applicationOwnerWhere(applicationPeriodId, encryptionService, fromUserId),
  })

  if (application === null) {
    return
  }

  const survivingApplication = await handle.committeeApplication.findUnique({
    where: applicationOwnerWhere(applicationPeriodId, encryptionService, toUserId),
  })

  if (survivingApplication === null) {
    const submission = await decryptSubmission(encryptionService, application)
    const updated = await encryptSubmission(encryptionService, { ...submission, userId: toUserId })

    await handle.committeeApplication.update({
      where: {
        id: application.id,
      },
      data: updated,
    })

    return
  }

  await handle.committeeApplication.delete({
    where: {
      id: application.id,
    },
  })

  if (isSchedulePublished) {
    await publishApplicationLists(handle, applicationPeriodId, encryptionService)
  }
}

async function reassignInterviewAttendees(
  handle: DBHandle,
  applicationPeriodId: CommitteeApplicationPeriodId,
  encryptionService: EncryptionService,
  fromUserId: string,
  toUserId: string
) {
  const attendees = await handle.committeeApplicationInterviewAttendee.findMany({
    select: {
      id: true,
      groupSelectionId: true,
      createdAt: true,
    },
    where: {
      groupSelection: {
        application: {
          applicationPeriodId,
        },
      },
    },
  })

  for (const attendee of attendees) {
    const previousAttendeeId = encryptionService.createLookupToken("attendee", attendee.groupSelectionId, fromUserId)

    if (attendee.id !== previousAttendeeId) {
      continue
    }

    const updated = await encryptAttendee(encryptionService, attendee.groupSelectionId, toUserId)

    await handle.committeeApplicationInterviewAttendee.upsert({
      where: {
        id: updated.id,
      },
      create: {
        ...updated,
        createdAt: attendee.createdAt,
      },
      update: {},
    })
    await handle.committeeApplicationInterviewAttendee.delete({
      where: {
        id: attendee.id,
      },
    })
  }
}
