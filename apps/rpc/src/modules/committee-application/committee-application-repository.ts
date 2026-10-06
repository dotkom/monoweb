import type { DBHandle, Prisma } from "@dotkomonline/db"
import { type Pageable, pageQuery } from "@dotkomonline/utils"
import { z } from "zod"
import { parseOrReport } from "../../invariant"
import type { UserId } from "../user/user"
import {
  CommitteeApplicationSchema,
  type CommitteeApplicationPeriodId,
  CommitteeApplicationPeriodSchema,
  type CommitteeApplicationPeriodConfiguration,
  CommitteeApplicationPeriodConfigurationSchema,
  type CommitteeApplicationGroupConfiguration,
  type CommitteeApplicationGroupId,
  CommitteeApplicationGroupSchema,
  CommitteeApplicationGroupWithInterviewBlocksSchema,
  type CommitteeApplicationGroupSelectionId,
  CommitteeApplicationGroupSelectionSchema,
  type CommitteeApplicationId,
  type CommitteeApplicationSubmit,
  type CommitteeApplicationUpdate,
  type CommitteeApplicationInterviewBlockId,
  type CommitteeApplicationInterviewBlockInput,
  CommitteeApplicationInterviewBlockSchema,
  type CommitteeApplicationInterviewId,
  type CommitteeApplicationInterviewAssignment,
  CommitteeApplicationInterviewSchema,
} from "./committee-application"

// Prisma represents PostgreSQL TIME as a Date based at the Unix epoch in UTC. This turns it into a string in the format
// "HH:mm", which we use in our domain.
const INTERVIEW_TIME_CODEC = z.codec(
  z.date().refine((time) => time.getUTCSeconds() === 0),
  CommitteeApplicationPeriodSchema.shape.interviewsStartTime,
  {
    // .toISOString() => "Sun Dec 06 2026 18:50:03 GMT+0100 (Central European Standard Time)"
    // .slice(11, 16) => "18:50"
    decode: (time) => time.toISOString().slice(11, 16),
    encode: (time) => new Date(`1970-01-01T${time}:00Z`),
  }
)

const STORED_INTERVIEW_HOURS = {
  interviewsStartTime: INTERVIEW_TIME_CODEC,
  interviewsEndTime: INTERVIEW_TIME_CODEC,
}

const StoredPeriodSchema = CommitteeApplicationPeriodSchema.extend(STORED_INTERVIEW_HOURS)
const StoredPeriodConfigurationSchema = CommitteeApplicationPeriodConfigurationSchema.extend(STORED_INTERVIEW_HOURS)

const APPLICATION_INCLUDE = {
  groupSelections: {
    orderBy: [
      {
        rank: "asc",
      },
      {
        id: "asc",
      },
    ],
  },
  availabilityBlocks: {
    orderBy: {
      startsAt: "asc",
    },
  },
} satisfies Prisma.CommitteeApplicationInclude

export type CommitteeApplicationRepository = ReturnType<typeof getCommitteeApplicationRepository>

export function getCommitteeApplicationRepository() {
  return {
    async createPeriod(handle: DBHandle, data: CommitteeApplicationPeriodConfiguration) {
      const storedApplicationPeriod = await handle.committeeApplicationPeriod.create({
        data: StoredPeriodConfigurationSchema.encode(data),
      })

      return parseOrReport(StoredPeriodSchema, storedApplicationPeriod)
    },

    async deletePeriod(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
      await handle.committeeApplicationPeriod.delete({
        where: {
          id: applicationPeriodId,
        },
      })
    },

    async findPeriodById(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
      const storedApplicationPeriod = await handle.committeeApplicationPeriod.findUnique({
        where: {
          id: applicationPeriodId,
        },
      })

      return parseOrReport(StoredPeriodSchema.nullable(), storedApplicationPeriod)
    },

    async findManyPeriods(handle: DBHandle, page: Pageable) {
      const storedApplicationPeriods = await handle.committeeApplicationPeriod.findMany({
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

    async findOpenPeriod(handle: DBHandle, currentTime: Date) {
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

      return {
        ...parseOrReport(StoredPeriodSchema, applicationPeriod),
        groups: applicationPeriod.groups,
      }
    },

    async updatePeriod(
      handle: DBHandle,
      applicationPeriodId: CommitteeApplicationPeriodId,
      data: Partial<CommitteeApplicationPeriodConfiguration>
    ) {
      const storedApplicationPeriod = await handle.committeeApplicationPeriod.update({
        where: {
          id: applicationPeriodId,
        },
        data: StoredPeriodConfigurationSchema.partial().encode(data),
      })

      return parseOrReport(StoredPeriodSchema, storedApplicationPeriod)
    },

    async setInterviewsPublishedAt(
      handle: DBHandle,
      applicationPeriodId: CommitteeApplicationPeriodId,
      publishedAt: Date | null
    ) {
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

    async createGroups(
      handle: DBHandle,
      applicationPeriodId: CommitteeApplicationPeriodId,
      groups: CommitteeApplicationGroupConfiguration[]
    ) {
      await handle.committeeApplicationGroup.createMany({
        data: groups.map((group) => {
          return {
            ...group,
            applicationPeriodId,
          }
        }),
      })
    },

    async deleteGroups(handle: DBHandle, applicationGroupIds: CommitteeApplicationGroupId[]) {
      await handle.committeeApplicationGroup.deleteMany({
        where: {
          id: {
            in: applicationGroupIds,
          },
        },
      })
    },

    async findApplicationGroupById(handle: DBHandle, applicationGroupId: CommitteeApplicationGroupId) {
      const storedApplicationGroup = await handle.committeeApplicationGroup.findUnique({
        where: {
          id: applicationGroupId,
        },
      })

      return parseOrReport(CommitteeApplicationGroupSchema.nullable(), storedApplicationGroup)
    },

    async findManyGroupsByPeriodId(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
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

    async findManyGroupsWithInterviewBlocksByPeriodId(
      handle: DBHandle,
      applicationPeriodId: CommitteeApplicationPeriodId
    ) {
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

    async findGroupSelectionById(handle: DBHandle, groupSelectionId: CommitteeApplicationGroupSelectionId) {
      const storedGroupSelection = await handle.committeeApplicationGroupSelection.findUnique({
        where: {
          id: groupSelectionId,
        },
      })

      return parseOrReport(CommitteeApplicationGroupSelectionSchema.nullable(), storedGroupSelection)
    },

    async updateGroup(
      handle: DBHandle,
      applicationGroupId: CommitteeApplicationGroupId,
      data: CommitteeApplicationGroupConfiguration
    ) {
      await handle.committeeApplicationGroup.update({
        where: {
          id: applicationGroupId,
        },
        data,
      })
    },

    async countGroupSelections(handle: DBHandle, applicationGroupId: CommitteeApplicationGroupId) {
      return handle.committeeApplicationGroupSelection.count({
        where: {
          applicationGroupId,
        },
      })
    },

    async submitApplication(handle: DBHandle, userId: UserId, data: CommitteeApplicationSubmit) {
      const application = await handle.committeeApplication.create({
        data: {
          userId,
          applicationPeriodId: data.applicationPeriodId,
          aboutMe: data.aboutMe,
          studyYear: data.studyYear,
          groupSelections: {
            createMany: {
              data: data.groupSelections,
            },
          },
          availabilityBlocks: {
            createMany: {
              data: data.interviewAvailability,
            },
          },
        },
        include: APPLICATION_INCLUDE,
      })

      return parseOrReport(CommitteeApplicationSchema, application)
    },

    async findApplicationById(handle: DBHandle, applicationId: CommitteeApplicationId) {
      const storedApplication = await handle.committeeApplication.findUnique({
        where: {
          id: applicationId,
        },
        include: APPLICATION_INCLUDE,
      })

      return parseOrReport(CommitteeApplicationSchema.nullable(), storedApplication)
    },

    async findManyApplicationsByPeriodId(
      handle: DBHandle,
      applicationPeriodId: CommitteeApplicationPeriodId,
      page: Pageable
    ) {
      const storedApplications = await handle.committeeApplication.findMany({
        ...pageQuery(page),
        where: {
          applicationPeriodId,
        },
        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "asc",
          },
        ],
        include: APPLICATION_INCLUDE,
      })

      return parseOrReport(CommitteeApplicationSchema.array(), storedApplications)
    },

    async findApplicantView(handle: DBHandle, userId: UserId, applicationPeriodId?: CommitteeApplicationPeriodId) {
      return handle.committeeApplication.findFirst({
        where: {
          userId,
          applicationPeriodId,
          applicationPeriod: {
            isDraft: false,
          },
        },
        orderBy: [
          {
            applicationPeriod: {
              applicationsOpenAt: "desc",
            },
          },
          {
            id: "asc",
          },
        ],
        include: {
          ...APPLICATION_INCLUDE,
          applicationPeriod: true,
          groupSelections: {
            orderBy: [
              {
                rank: "asc",
              },
              {
                id: "asc",
              },
            ],
            include: {
              applicationGroup: {
                include: {
                  group: true,
                },
              },
              interview: {
                include: {
                  interviewBlock: true,
                },
              },
            },
          },
        },
      })
    },

    async findApplicantDetailsById(handle: DBHandle, applicationId: CommitteeApplicationId) {
      return handle.committeeApplication.findUnique({
        where: {
          id: applicationId,
        },
        include: {
          user: true,
          availabilityBlocks: {
            orderBy: {
              startsAt: "asc",
            },
          },
          groupSelections: {
            orderBy: [
              {
                rank: "asc",
              },
              {
                id: "asc",
              },
            ],
            include: {
              applicationGroup: true,
              interview: {
                include: {
                  interviewBlock: true,
                },
              },
              interviewAttendees: {
                orderBy: {
                  createdAt: "asc",
                },
                include: {
                  user: true,
                },
              },
            },
          },
        },
      })
    },

    async updateApplication(handle: DBHandle, applicationId: CommitteeApplicationId, data: CommitteeApplicationUpdate) {
      const application = await handle.committeeApplication.update({
        where: {
          id: applicationId,
        },
        data: {
          aboutMe: data.aboutMe,
          studyYear: data.studyYear,
          groupSelections: {
            deleteMany: {},
            createMany: {
              data: data.groupSelections,
            },
          },
          availabilityBlocks: {
            deleteMany: {},
            createMany: {
              data: data.interviewAvailability,
            },
          },
        },
        include: APPLICATION_INCLUDE,
      })

      return parseOrReport(CommitteeApplicationSchema, application)
    },

    async findGroupSelection(
      handle: DBHandle,
      applicationId: CommitteeApplicationId,
      applicationGroupId: CommitteeApplicationGroupId
    ) {
      return handle.committeeApplicationGroupSelection.findUnique({
        where: {
          applicationId_applicationGroupId: {
            applicationId,
            applicationGroupId,
          },
        },
      })
    },

    async addInterviewAttendee(
      handle: DBHandle,
      groupSelectionId: CommitteeApplicationGroupSelectionId,
      userId: UserId
    ) {
      await handle.committeeApplicationInterviewAttendee.upsert({
        where: {
          groupSelectionId_userId: {
            groupSelectionId,
            userId,
          },
        },
        create: {
          groupSelectionId,
          userId,
        },
        update: {},
      })
    },

    async removeInterviewAttendee(
      handle: DBHandle,
      groupSelectionId: CommitteeApplicationGroupSelectionId,
      userId: UserId
    ) {
      await handle.committeeApplicationInterviewAttendee.deleteMany({
        where: {
          groupSelectionId,
          userId,
        },
      })
    },

    async findInterviewBlockById(handle: DBHandle, interviewBlockId: CommitteeApplicationInterviewBlockId) {
      const storedInterviewBlock = await handle.committeeApplicationInterviewBlock.findUnique({
        where: {
          id: interviewBlockId,
        },
      })

      return parseOrReport(CommitteeApplicationInterviewBlockSchema.nullable(), storedInterviewBlock)
    },

    async findManyInterviewBlocksByGroupId(handle: DBHandle, applicationGroupId: CommitteeApplicationGroupId) {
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

    async deleteInterviewBlocksExcept(
      handle: DBHandle,
      applicationGroupId: CommitteeApplicationGroupId,
      retainedBlockIds: string[]
    ) {
      await handle.committeeApplicationInterviewBlock.deleteMany({
        where: {
          applicationGroupId,
          id: {
            notIn: retainedBlockIds,
          },
        },
      })
    },

    async upsertInterviewBlock(
      handle: DBHandle,
      applicationGroupId: CommitteeApplicationGroupId,
      block: CommitteeApplicationInterviewBlockInput
    ) {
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

    async createInterview(handle: DBHandle, data: CommitteeApplicationInterviewAssignment) {
      const storedInterview = await handle.committeeApplicationInterview.create({
        data,
      })

      return parseOrReport(CommitteeApplicationInterviewSchema, storedInterview)
    },

    async deleteInterview(handle: DBHandle, interviewId: CommitteeApplicationInterviewId) {
      await handle.committeeApplicationInterview.delete({
        where: {
          id: interviewId,
        },
      })
    },

    async findInterviewById(handle: DBHandle, interviewId: CommitteeApplicationInterviewId) {
      const storedInterview = await handle.committeeApplicationInterview.findUnique({
        where: {
          id: interviewId,
        },
      })

      return parseOrReport(CommitteeApplicationInterviewSchema.nullable(), storedInterview)
    },

    async updateInterview(
      handle: DBHandle,
      interviewId: CommitteeApplicationInterviewId,
      data: CommitteeApplicationInterviewAssignment
    ) {
      const result = await handle.committeeApplicationInterview.update({
        where: {
          id: interviewId,
        },
        data,
      })

      return parseOrReport(CommitteeApplicationInterviewSchema, result)
    },

    async findManyInterviewsByPeriodId(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
      const storedInterviews = await handle.committeeApplicationInterview.findMany({
        where: {
          groupSelection: {
            applicationPeriodId,
          },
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

      return parseOrReport(CommitteeApplicationInterviewSchema.array(), storedInterviews)
    },

    async findManyGroupMatchingsByPeriodId(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
      return handle.committeeApplicationGroup.findMany({
        where: {
          applicationPeriodId,
        },
        orderBy: {
          groupId: "asc",
        },
        include: {
          groupSelections: {
            include: {
              interview: {
                include: {
                  interviewBlock: true,
                },
              },
              interviewAttendees: {
                orderBy: {
                  createdAt: "asc",
                },
                include: {
                  user: true,
                },
              },
              application: {
                include: {
                  user: true,
                  availabilityBlocks: {
                    orderBy: {
                      startsAt: "asc",
                    },
                  },
                },
              },
            },
          },
        },
      })
    },

    async findInterviewMatchingInput(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
      return handle.committeeApplicationPeriod.findUnique({
        where: {
          id: applicationPeriodId,
        },
        select: {
          applications: {
            select: {
              id: true,
              groupSelections: {
                orderBy: APPLICATION_INCLUDE.groupSelections.orderBy,
                select: {
                  id: true,
                  applicationId: true,
                  applicationGroupId: true,
                },
              },
              availabilityBlocks: {
                orderBy: APPLICATION_INCLUDE.availabilityBlocks.orderBy,
                select: {
                  applicationId: true,
                  startsAt: true,
                  endsAt: true,
                },
              },
            },
          },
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
    },

    async replaceInterviews(
      handle: DBHandle,
      applicationPeriodId: CommitteeApplicationPeriodId,
      interviews: CommitteeApplicationInterviewAssignment[]
    ) {
      await handle.committeeApplicationInterview.deleteMany({
        where: {
          groupSelection: {
            applicationPeriodId,
          },
        },
      })

      if (interviews.length > 0) {
        await handle.committeeApplicationInterview.createMany({
          data: interviews,
        })
      }
    },
  }
}
