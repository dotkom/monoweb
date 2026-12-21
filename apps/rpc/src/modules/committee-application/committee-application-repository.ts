import type { DBHandle, Prisma, User } from "@dotkomonline/db"
import { type Pageable, pageQuery } from "@dotkomonline/utils"
import { z } from "zod"
import type { EncryptionKeyProvider, EncryptionService } from "../encryption/encryption-service"
import type { UserId } from "../user/user"
import type {
  CommitteeApplication,
  CommitteeApplicationGroupId,
  CommitteeApplicationGroupSelection,
  CommitteeApplicationGroupSelectionId,
  CommitteeApplicationId,
  CommitteeApplicationInterview,
  CommitteeApplicationPeriodId,
} from "./committee-application"
import {
  PERIOD_KEY_SELECT,
  decryptApplication,
  decryptInterview,
  encryptApplication,
  getCommitteeApplicationEncryption,
} from "./committee-application-encryption"
import {
  type CommitteeApplicationPeriodRepository,
  getCommitteeApplicationPeriodRepository,
} from "./committee-application-period-repository"
import {
  type CommitteeApplicationInterviewRepository,
  getCommitteeApplicationInterviewRepository,
} from "./committee-application-interview-repository"

const PublishedApplicationIdsSchema = z.string().array()

const INCLUDE_INTERVIEWS = {
  groupSelections: {
    include: {
      interview: true,
    },
  },
} satisfies Prisma.CommitteeApplicationInclude

type StoredApplicationWithInterviews = Prisma.CommitteeApplicationGetPayload<{ include: typeof INCLUDE_INTERVIEWS }>

export type CommitteeApplicationUser = Pick<User, "id" | "name" | "imageUrl" | "email" | "phone">

export interface CommitteeApplicationSelectionWithInterview extends CommitteeApplicationGroupSelection {
  interview: CommitteeApplicationInterview | null
}

export interface CommitteeApplicationWithInterviews extends CommitteeApplication {
  groupSelections: CommitteeApplicationSelectionWithInterview[]
}

export interface PublishedApplicationList {
  applicationGroupId: CommitteeApplicationGroupId
  applicationIds: CommitteeApplicationId[]
}

export interface CommitteeApplicationRepository
  extends CommitteeApplicationPeriodRepository,
    CommitteeApplicationInterviewRepository {
  create(handle: DBHandle, data: CommitteeApplication): Promise<CommitteeApplication>
  update(handle: DBHandle, data: CommitteeApplication): Promise<CommitteeApplication>
  updateApplicant(handle: DBHandle, application: CommitteeApplication, userId: UserId): Promise<void>
  delete(handle: DBHandle, applicationId: CommitteeApplicationId): Promise<void>
  findById(handle: DBHandle, applicationId: CommitteeApplicationId): Promise<CommitteeApplication | null>
  findManyByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    page?: Pageable
  ): Promise<CommitteeApplication[]>
  findWithInterviewsById(
    handle: DBHandle,
    applicationId: CommitteeApplicationId
  ): Promise<CommitteeApplicationWithInterviews | null>
  findWithInterviewsByPeriodIdAndUserId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    userId: UserId
  ): Promise<CommitteeApplicationWithInterviews | null>
  findManyWithInterviewsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    applicationIds?: CommitteeApplicationId[]
  ): Promise<CommitteeApplicationWithInterviews[]>
  findManyUsersByIds(handle: DBHandle, userIds: UserId[]): Promise<CommitteeApplicationUser[]>
  findByGroupSelectionId(
    handle: DBHandle,
    groupSelectionId: CommitteeApplicationGroupSelectionId
  ): Promise<CommitteeApplication | null>
  findPublishedApplicationIdsByGroupId(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId
  ): Promise<CommitteeApplicationId[]>
  updatePublishedApplicationLists(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    lists: PublishedApplicationList[]
  ): Promise<void>
  clearPublishedApplicationLists(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId): Promise<void>
}

async function decryptApplicationWithInterviews(
  encryptionService: EncryptionService,
  row: StoredApplicationWithInterviews
): Promise<CommitteeApplicationWithInterviews> {
  const application = await decryptApplication(encryptionService, row)
  const selectionsById = new Map(row.groupSelections.map((selection) => [selection.id, selection]))

  const pendingSelections = application.groupSelections.map(async (selection) => {
    const stored = selectionsById.get(selection.id)

    if (stored === undefined) {
      throw new Error("The encrypted application references a missing selection")
    }

    const interview = stored.interview === null ? null : await decryptInterview(encryptionService, stored.interview)

    return {
      ...selection,
      interview,
    }
  })
  const groupSelections = await Promise.all(pendingSelections)

  return { ...application, groupSelections }
}

export function getCommitteeApplicationRepository(keyProvider: EncryptionKeyProvider): CommitteeApplicationRepository {
  const encryption = getCommitteeApplicationEncryption(keyProvider)

  return {
    ...getCommitteeApplicationPeriodRepository(keyProvider),
    ...getCommitteeApplicationInterviewRepository(encryption),

    async create(handle, data) {
      const encryptionService = await encryption.forPeriodId(handle, data.applicationPeriodId)
      const encrypted = await encryptApplication(encryptionService, data)
      const groupSelections = data.groupSelections.map(({ id }) => ({ id }))

      await handle.committeeApplication.create({
        data: {
          id: data.id,
          applicationPeriodId: data.applicationPeriodId,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
          ...encrypted,
          groupSelections: {
            createMany: {
              data: groupSelections,
            },
          },
        },
      })

      return data
    },

    async update(handle, data) {
      const encryptionService = await encryption.forPeriodId(handle, data.applicationPeriodId)
      const encrypted = await encryptApplication(encryptionService, data)
      const groupSelections = data.groupSelections.map(({ id }) => ({ id }))

      await handle.committeeApplication.update({
        where: {
          id: data.id,
          applicationPeriodId: data.applicationPeriodId,
        },
        data: {
          updatedAt: data.updatedAt,
          ...encrypted,
          groupSelections: {
            deleteMany: {},
            createMany: {
              data: groupSelections,
            },
          },
        },
      })

      return data
    },

    async updateApplicant(handle, application, userId) {
      const encryptionService = await encryption.forPeriodId(handle, application.applicationPeriodId)
      const encrypted = await encryptApplication(encryptionService, { ...application, userId })

      await handle.committeeApplication.update({
        where: {
          id: application.id,
          applicationPeriodId: application.applicationPeriodId,
        },
        data: {
          ...encrypted,
          updatedAt: application.updatedAt,
        },
      })
    },

    async delete(handle, applicationId) {
      await handle.committeeApplication.delete({
        where: {
          id: applicationId,
        },
      })
    },

    async findById(handle, applicationId) {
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

      const encryptionService = await encryption.forPeriod(row.applicationPeriod)

      return decryptApplication(encryptionService, row)
    },

    async findManyByPeriodId(handle, applicationPeriodId, page) {
      const rows = await handle.committeeApplication.findMany({
        ...(page === undefined ? {} : pageQuery(page)),
        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "asc",
          },
        ],
        where: {
          applicationPeriodId,
        },
      })

      if (rows.length === 0) {
        return []
      }

      const encryptionService = await encryption.forPeriodId(handle, applicationPeriodId)
      const applications = rows.map((row) => decryptApplication(encryptionService, row))

      return Promise.all(applications)
    },

    async findWithInterviewsById(handle, applicationId) {
      const row = await handle.committeeApplication.findUnique({
        where: {
          id: applicationId,
        },
        include: {
          ...INCLUDE_INTERVIEWS,
          applicationPeriod: {
            select: PERIOD_KEY_SELECT,
          },
        },
      })

      if (row === null) {
        return null
      }

      const encryptionService = await encryption.forPeriod(row.applicationPeriod)

      return decryptApplicationWithInterviews(encryptionService, row)
    },

    async findWithInterviewsByPeriodIdAndUserId(handle, applicationPeriodId, userId) {
      const encryptionService = await encryption.forPeriodId(handle, applicationPeriodId)
      const applicantLookupToken = encryptionService.createLookupToken("owner", userId)
      const row = await handle.committeeApplication.findUnique({
        where: {
          applicationPeriodId_applicantLookupToken: {
            applicationPeriodId,
            applicantLookupToken,
          },
        },
        include: INCLUDE_INTERVIEWS,
      })

      if (row === null) {
        return null
      }

      return decryptApplicationWithInterviews(encryptionService, row)
    },

    async findManyWithInterviewsByPeriodId(handle, applicationPeriodId, applicationIds) {
      const rows = await handle.committeeApplication.findMany({
        where: {
          applicationPeriodId,
          id: {
            in: applicationIds,
          },
        },
        include: INCLUDE_INTERVIEWS,
      })

      if (rows.length === 0) {
        return []
      }

      const encryptionService = await encryption.forPeriodId(handle, applicationPeriodId)
      const applications = rows.map((row) => decryptApplicationWithInterviews(encryptionService, row))

      return Promise.all(applications)
    },

    async findManyUsersByIds(handle, userIds) {
      return handle.user.findMany({
        where: {
          id: {
            in: userIds,
          },
        },
        select: {
          id: true,
          name: true,
          imageUrl: true,
          email: true,
          phone: true,
        },
      })
    },

    async findByGroupSelectionId(handle, groupSelectionId) {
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

      const encryptionService = await encryption.forPeriod(selection.application.applicationPeriod)

      return decryptApplication(encryptionService, selection.application)
    },

    async findPublishedApplicationIdsByGroupId(handle, applicationGroupId) {
      const group = await handle.committeeApplicationGroup.findFirst({
        where: {
          id: applicationGroupId,
          applicationPeriod: {
            interviewsPublishedAt: {
              not: null,
            },
          },
        },
        select: {
          encryptedPublishedApplicationIds: true,
          applicationPeriod: {
            select: PERIOD_KEY_SELECT,
          },
        },
      })

      if (group === null || group.encryptedPublishedApplicationIds === null) {
        return []
      }

      const encryptionService = await encryption.forPeriod(group.applicationPeriod)

      return encryptionService.decrypt(PublishedApplicationIdsSchema, group.encryptedPublishedApplicationIds)
    },

    async updatePublishedApplicationLists(handle, applicationPeriodId, lists) {
      const encryptionService = await encryption.forPeriodId(handle, applicationPeriodId)

      for (const list of lists) {
        const encryptedPublishedApplicationIds = await encryptionService.encrypt(
          PublishedApplicationIdsSchema,
          list.applicationIds
        )

        await handle.committeeApplicationGroup.update({
          where: {
            id: list.applicationGroupId,
            applicationPeriodId,
          },
          data: {
            encryptedPublishedApplicationIds,
          },
        })
      }
    },

    async clearPublishedApplicationLists(handle, applicationPeriodId) {
      await handle.committeeApplicationGroup.updateMany({
        where: {
          applicationPeriodId,
        },
        data: {
          encryptedPublishedApplicationIds: null,
        },
      })
    },
  }
}
