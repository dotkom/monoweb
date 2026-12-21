import { randomUUID } from "node:crypto"
import type { DBHandle } from "@dotkomonline/db"
import { parseOrReport } from "../../invariant"
import {
  type CommitteeApplicationPeriodId,
  type CommitteeApplicationGroupId,
  type CommitteeApplicationInterviewBlock,
  type CommitteeApplicationInterviewBlockId,
  type CommitteeApplicationInterviewBlockInput,
  type CommitteeApplicationInterviewId,
  type CommitteeApplicationInterview,
  type CommitteeApplicationInterviewAssignment,
  type InterviewSlot,
  CommitteeApplicationInterviewSchema,
  CommitteeApplicationInterviewBlockSchema,
} from "./committee-application"
import {
  type CommitteeApplicationEncryption,
  decryptInterview,
  encryptInterview,
} from "./committee-application-encryption"

export interface CommitteeApplicationInterviewRepository {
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
    retainedBlockIds: CommitteeApplicationInterviewBlockId[]
  ): Promise<void>
  upsertInterviewBlock(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId,
    block: CommitteeApplicationInterviewBlockInput
  ): Promise<void>

  createInterview(handle: DBHandle, data: InterviewSlot & { id?: string }): Promise<CommitteeApplicationInterview>
  deleteInterview(handle: DBHandle, interviewId: CommitteeApplicationInterviewId): Promise<void>
  findInterviewById(
    handle: DBHandle,
    interviewId: CommitteeApplicationInterviewId
  ): Promise<CommitteeApplicationInterview | null>
  updateInterview(
    handle: DBHandle,
    interviewId: CommitteeApplicationInterviewId,
    data: CommitteeApplicationInterview
  ): Promise<CommitteeApplicationInterview>
  findManyInterviewsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationInterview[]>
  deleteInterviewsByPeriodId(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId): Promise<void>
  createManyInterviews(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    interviews: CommitteeApplicationInterviewAssignment[]
  ): Promise<void>
}

export function getCommitteeApplicationInterviewRepository(
  encryption: CommitteeApplicationEncryption
): CommitteeApplicationInterviewRepository {
  return {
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
      const encryptionService = await encryption.forGroupSelectionId(handle, data.groupSelectionId)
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

      const encryptionService = await encryption.forGroupSelectionId(handle, storedInterview.groupSelectionId)

      return decryptInterview(encryptionService, storedInterview)
    },

    async updateInterview(handle, interviewId, data) {
      const encryptionService = await encryption.forGroupSelectionId(handle, data.groupSelectionId)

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

      const encryptionService = await encryption.forPeriodId(handle, applicationPeriodId)

      const pendingInterviews = rows.map((row) => decryptInterview(encryptionService, row))

      return Promise.all(pendingInterviews)
    },

    async deleteInterviewsByPeriodId(handle, applicationPeriodId) {
      await handle.committeeApplicationInterview.deleteMany({
        where: {
          groupSelection: {
            application: {
              applicationPeriodId,
            },
          },
        },
      })
    },

    async createManyInterviews(handle, applicationPeriodId, interviews) {
      const encryptionService = await encryption.forPeriodId(handle, applicationPeriodId)
      const pendingAssignments = interviews.map((interview) =>
        encryptInterview(encryptionService, randomUUID(), interview)
      )
      const assignments = await Promise.all(pendingAssignments)

      await handle.committeeApplicationInterview.createMany({
        data: assignments,
      })
    },
  }
}
