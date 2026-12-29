import { randomUUID } from "node:crypto"
import type { DBHandle, Group, Prisma } from "@dotkomonline/db"
import { tz } from "@date-fns/tz"
import { type Pageable, pageQuery } from "@dotkomonline/utils"
import { format, parseISO } from "date-fns"
import { z } from "zod"
import { parseOrReport } from "../../invariant"
import type { EncryptionKeyProvider } from "../encryption/encryption-service"
import { GroupSchema, type GroupId } from "../group/group"
import type { UserId } from "../user/user"
import {
  type CommitteeApplicationPeriod,
  type CommitteeApplicationPeriodId,
  type CommitteeApplicationPeriodTarget,
  type CommitteeApplicationPeriodConfiguration,
  type CommitteeApplicationGroup,
  type CommitteeApplicationGroupWithInterviewBlocks,
  type CommitteeApplicationGroupConfiguration,
  type CommitteeApplicationGroupId,
  CommitteeApplicationPeriodSchema,
  CommitteeApplicationPeriodConfigurationSchema,
  CommitteeApplicationGroupSchema,
  CommitteeApplicationGroupWithInterviewBlocksSchema,
} from "./committee-application"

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

const PERIOD_ORGANIZERS_INCLUDE = {
  organizers: {
    select: {
      userId: true,
    },
  },
} as const

const GROUP_REPRESENTATIVES_INCLUDE = {
  representatives: {
    select: {
      userId: true,
    },
  },
} as const

const StoredGroupSchema = GroupSchema.omit({ roles: true, eventCount: true })
const StoredPeriodGroupSchema = CommitteeApplicationGroupSchema.extend({
  group: StoredGroupSchema,
})
const StoredPeriodGroupWithInterviewBlocksSchema = CommitteeApplicationGroupWithInterviewBlocksSchema.extend({
  group: StoredGroupSchema,
})

function organizerWrites(organizerIds: UserId[]) {
  return {
    organizers: {
      create: organizerIds.map((userId) => ({ userId })),
    },
  }
}

interface CommitteeApplicationGroupWithProfile extends CommitteeApplicationGroup {
  group: Group
}

export type CommitteeApplicationGroupDetails = CommitteeApplicationGroupWithProfile &
  CommitteeApplicationGroupWithInterviewBlocks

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

export interface CommitteeApplicationPeriodRepository {
  createPeriod(
    handle: DBHandle,
    data: CommitteeApplicationPeriodConfiguration & { id?: string },
    organizerIds: UserId[]
  ): Promise<CommitteeApplicationPeriod>
  deletePeriod(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId): Promise<void>
  findPeriodById(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationPeriod | null>
  findManyPeriods(handle: DBHandle, page: Pageable, organizerId?: UserId): Promise<CommitteeApplicationPeriod[]>
  findManyPeriodsWithApplications(
    handle: DBHandle,
    applicationPeriodId?: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationPeriod[]>
  findManyPeriodsByOrganizerId(handle: DBHandle, userId: UserId): Promise<CommitteeApplicationPeriod[]>
  findOpenPeriod(
    handle: DBHandle,
    currentTime: Date
  ): Promise<(CommitteeApplicationPeriod & { groups: CommitteeApplicationGroupWithProfile[] }) | null>
  updatePeriod(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    data: Partial<CommitteeApplicationPeriodConfiguration>,
    organizerIds: UserId[]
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
    groups: Omit<CommitteeApplicationGroupConfiguration, "representativeIds">[]
  ): Promise<Pick<CommitteeApplicationGroup, "id" | "groupId">[]>
  deleteGroups(handle: DBHandle, applicationGroupIds: CommitteeApplicationGroupId[]): Promise<void>
  findGroupById(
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
  updateGroup(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId,
    data: Omit<CommitteeApplicationGroupConfiguration, "representativeIds">
  ): Promise<void>
  replaceGroupRepresentatives(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId,
    representativeIds: readonly string[]
  ): Promise<void>
  findPublishedGroupIdsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    groupIds: GroupId[]
  ): Promise<CommitteeApplicationGroupId[]>

  findManyGroupsWithDetailsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationGroupDetails[]>
}

export function getCommitteeApplicationPeriodRepository(
  keyProvider: EncryptionKeyProvider
): CommitteeApplicationPeriodRepository {
  return {
    async createPeriod(handle, data, organizerIds) {
      const id = data.id ?? randomUUID()
      const encryptedKey = await keyProvider.createEncryptedKey(id)

      const storedApplicationPeriod = await handle.committeeApplicationPeriod.create({
        data: {
          ...StoredPeriodConfigurationSchema.encode(data),
          id,
          encryptedKey,
          ...organizerWrites(organizerIds),
        },
        include: PERIOD_ORGANIZERS_INCLUDE,
      })

      return parseOrReport(StoredPeriodSchema, {
        ...storedApplicationPeriod,
        organizerIds: storedApplicationPeriod.organizers.map((organizer) => organizer.userId),
      })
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
        include: PERIOD_ORGANIZERS_INCLUDE,
      })

      return parseOrReport(
        StoredPeriodSchema.nullable(),
        storedApplicationPeriod === null
          ? null
          : {
              ...storedApplicationPeriod,
              organizerIds: storedApplicationPeriod.organizers.map((organizer) => organizer.userId),
            }
      )
    },

    async findManyPeriods(handle, page, organizerId) {
      const storedApplicationPeriods = await handle.committeeApplicationPeriod.findMany({
        where:
          organizerId === undefined
            ? undefined
            : {
                organizers: {
                  some: {
                    userId: organizerId,
                  },
                },
              },
        ...pageQuery(page),
        orderBy: [
          {
            applicationsOpenAt: "desc",
          },
          {
            id: "asc",
          },
        ],
        include: PERIOD_ORGANIZERS_INCLUDE,
      })

      return parseOrReport(
        StoredPeriodSchema.array(),
        storedApplicationPeriods.map((storedApplicationPeriod) => ({
          ...storedApplicationPeriod,
          organizerIds: storedApplicationPeriod.organizers.map((organizer) => organizer.userId),
        }))
      )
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
          ...PERIOD_ORGANIZERS_INCLUDE,
          groups: {
            omit: {
              encryptedPublishedApplicationIds: true,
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
              ...GROUP_REPRESENTATIVES_INCLUDE,
            },
          },
        },
      })

      if (applicationPeriod === null) {
        return null
      }

      return {
        ...parseOrReport(StoredPeriodSchema, {
          ...applicationPeriod,
          organizerIds: applicationPeriod.organizers.map((organizer) => organizer.userId),
        }),
        groups: parseOrReport(
          StoredPeriodGroupSchema.array(),
          applicationPeriod.groups.map((applicationGroup) => ({
            ...applicationGroup,
            representativeIds: applicationGroup.representatives.map((representative) => representative.userId),
          }))
        ),
      }
    },

    async updatePeriod(handle, applicationPeriodId, data, organizerIds) {
      const storedApplicationPeriod = await handle.committeeApplicationPeriod.update({
        where: {
          id: applicationPeriodId,
        },
        data: {
          ...StoredPeriodConfigurationSchema.partial().encode(data),
          organizers: {
            deleteMany: {},
            create: organizerIds.map((userId) => ({ userId })),
          },
        },
        include: PERIOD_ORGANIZERS_INCLUDE,
      })

      return parseOrReport(StoredPeriodSchema, {
        ...storedApplicationPeriod,
        organizerIds: storedApplicationPeriod.organizers.map((organizer) => organizer.userId),
      })
    },

    async findManyPeriodsWithApplications(handle, applicationPeriodId) {
      const periods = await handle.committeeApplicationPeriod.findMany({
        where: {
          id: applicationPeriodId,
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
        include: PERIOD_ORGANIZERS_INCLUDE,
      })

      return parseOrReport(
        StoredPeriodSchema.array(),
        periods.map((period) => ({
          ...period,
          organizerIds: period.organizers.map((organizer) => organizer.userId),
        }))
      )
    },

    async findManyPeriodsByOrganizerId(handle, userId) {
      const periods = await handle.committeeApplicationPeriod.findMany({
        where: {
          organizers: {
            some: {
              userId,
            },
          },
        },
        include: PERIOD_ORGANIZERS_INCLUDE,
      })

      return parseOrReport(
        StoredPeriodSchema.array(),
        periods.map((period) => ({
          ...period,
          organizerIds: period.organizers.map((organizer) => organizer.userId),
        }))
      )
    },

    async setInterviewsPublishedAt(handle, applicationPeriodId, publishedAt) {
      const data = await handle.committeeApplicationPeriod.update({
        where: {
          id: applicationPeriodId,
        },
        data: {
          interviewsPublishedAt: publishedAt,
        },
        include: PERIOD_ORGANIZERS_INCLUDE,
      })

      return parseOrReport(StoredPeriodSchema, {
        ...data,
        organizerIds: data.organizers.map((organizer) => organizer.userId),
      })
    },

    async findPeriodOrganizerIds(handle, target) {
      const period = await handle.committeeApplicationPeriod.findFirst({
        where: getPeriodFilter(target),
        select: {
          organizers: {
            select: {
              userId: true,
            },
          },
        },
      })

      return parseOrReport(z.array(z.string()), period?.organizers.map((organizer) => organizer.userId) ?? [])
    },

    async createGroups(handle, applicationPeriodId, groups) {
      await handle.committeeApplicationGroup.createMany({
        data: groups.map((group) => ({
          ...group,
          applicationPeriodId,
        })),
      })

      const createdGroups = await handle.committeeApplicationGroup.findMany({
        where: {
          applicationPeriodId,
          groupId: {
            in: groups.map((group) => group.groupId),
          },
        },
        select: {
          id: true,
          groupId: true,
        },
      })

      return parseOrReport(z.array(z.object({ id: z.string(), groupId: z.string() })), createdGroups)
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

    async findGroupById(handle, applicationGroupId) {
      const storedApplicationGroup = await handle.committeeApplicationGroup.findUnique({
        where: {
          id: applicationGroupId,
        },
        include: GROUP_REPRESENTATIVES_INCLUDE,
      })

      return parseOrReport(
        CommitteeApplicationGroupSchema.nullable(),
        storedApplicationGroup === null
          ? null
          : {
              ...storedApplicationGroup,
              representativeIds: storedApplicationGroup.representatives.map((representative) => representative.userId),
            }
      )
    },

    async findManyGroupsByPeriodId(handle, applicationPeriodId) {
      const applicationGroups = await handle.committeeApplicationGroup.findMany({
        where: {
          applicationPeriodId,
        },
        orderBy: {
          groupId: "asc",
        },
        include: GROUP_REPRESENTATIVES_INCLUDE,
      })

      return parseOrReport(
        CommitteeApplicationGroupSchema.array(),
        applicationGroups.map((applicationGroup) => ({
          ...applicationGroup,
          representativeIds: applicationGroup.representatives.map((representative) => representative.userId),
        }))
      )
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
          ...GROUP_REPRESENTATIVES_INCLUDE,
          interviewBlocks: {
            orderBy: {
              updatedAt: "desc",
            },
          },
        },
      })

      return parseOrReport(
        CommitteeApplicationGroupWithInterviewBlocksSchema.array(),
        applicationGroups.map((applicationGroup) => ({
          ...applicationGroup,
          representativeIds: applicationGroup.representatives.map((representative) => representative.userId),
        }))
      )
    },

    async updateGroup(handle, applicationGroupId, data) {
      await handle.committeeApplicationGroup.update({
        where: {
          id: applicationGroupId,
        },
        data,
      })
    },

    async replaceGroupRepresentatives(handle, applicationGroupId, representativeIds) {
      await handle.committeeApplicationGroup.update({
        where: {
          id: applicationGroupId,
        },
        data: {
          representatives: {
            deleteMany: {},
            create: representativeIds.map((userId) => ({ userId })),
          },
        },
      })
    },

    async findPublishedGroupIdsByPeriodId(handle, applicationPeriodId, groupIds) {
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

      return parseOrReport(
        z.array(z.string()),
        groups.map((group) => group.id)
      )
    },

    async findManyGroupsWithDetailsByPeriodId(handle, applicationPeriodId) {
      const applicationGroups = await handle.committeeApplicationGroup.findMany({
        where: {
          applicationPeriodId,
        },
        omit: {
          encryptedPublishedApplicationIds: true,
        },
        include: {
          group: true,
          interviewBlocks: true,
          ...GROUP_REPRESENTATIVES_INCLUDE,
        },
        orderBy: {
          groupId: "asc",
        },
      })

      return parseOrReport(
        StoredPeriodGroupWithInterviewBlocksSchema.array(),
        applicationGroups.map((applicationGroup) => ({
          ...applicationGroup,
          representativeIds: applicationGroup.representatives.map((representative) => representative.userId),
        }))
      )
    },
  }
}
