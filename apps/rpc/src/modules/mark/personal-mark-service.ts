import { MARK_NOTIFICATION } from "../notification/definitions/mark"
import type { NotificationService } from "../notification/notification-service"
import type { DBHandle } from "@dotkomonline/db"
import {
  INDEFINITE_SUSPENSION_DURATION,
  type Mark,
  type MarkId,
  type PersonalMark,
  type PersonalMarkDetails,
  type Punishment,
  SUSPENSION_MARK_WEIGHT,
  type VisiblePersonalMarkDetails,
} from "./mark"
import type { UserId } from "../user/user"
import { getPunishmentExpiryDate } from "@dotkomonline/utils"
import { isPast } from "date-fns"
import { NotFoundError } from "../../error"
import type { MarkService } from "./mark-service"
import type { PersonalMarkRepository } from "./personal-mark-repository"

export interface PersonalMarkService {
  findPersonalMarksByMarkId(handle: DBHandle, markId: MarkId): Promise<PersonalMark[]>
  findMarksByUserId(handle: DBHandle, userId: UserId): Promise<Mark[]>
  findPersonalMarksByUserId(handle: DBHandle, userId: UserId): Promise<PersonalMark[]>
  addToUser(handle: DBHandle, userId: UserId, markId: MarkId, givenByUserId?: UserId): Promise<PersonalMark>
  /**
   * Remove a personal mark from a user
   *
   * @throws {NotFoundError} if the personal mark does not exist
   */
  removeFromUser(handle: DBHandle, userId: UserId, markId: MarkId): Promise<PersonalMark>
  countUsersByMarkId(handle: DBHandle, markId: MarkId): Promise<number>

  findPersonalMarkDetails(handle: DBHandle, markId: MarkId): Promise<PersonalMarkDetails[]>
  listVisibleInformationForUser(handle: DBHandle, userId: UserId): Promise<VisiblePersonalMarkDetails[]>

  findPunishmentByUserId(handle: DBHandle, userId: UserId): Promise<Punishment | null>
}

export function getPersonalMarkService(
  personalMarkRepository: PersonalMarkRepository,
  markService: MarkService,
  notificationService: NotificationService
): PersonalMarkService {
  async function findActiveMarks(handle: DBHandle, userId: UserId): Promise<Mark[]> {
    const personalMarks = await personalMarkRepository.findManyByUserId(handle, userId)
    if (personalMarks.length === 0) {
      return []
    }

    const marks = await markService.findMany(
      handle,
      { byId: personalMarks.map((personalMark) => personalMark.markId) },
      { take: personalMarks.length }
    )

    return personalMarks.flatMap((personalMark) => {
      const mark = marks.find((candidate) => candidate.id === personalMark.markId)
      if (!mark || isPast(getPunishmentExpiryDate(personalMark.createdAt, mark.duration))) {
        return []
      }

      return [mark]
    })
  }

  async function findActiveMarkStatus(handle: DBHandle, userId: UserId) {
    const activeMarks = await findActiveMarks(handle, userId)
    const totalMarkWeight = activeMarks.reduce((total, mark) => total + mark.weight, 0)

    return {
      totalMarkWeight,
      isSuspended: totalMarkWeight >= SUSPENSION_MARK_WEIGHT,
    }
  }

  return {
    async findPersonalMarksByMarkId(handle, markId) {
      return await personalMarkRepository.findManyByMarkId(handle, markId)
    },

    async findPersonalMarkDetails(handle, markId) {
      return await personalMarkRepository.findDetailsByMarkId(handle, markId)
    },

    async findPersonalMarksByUserId(handle, userId) {
      return await personalMarkRepository.findManyByUserId(handle, userId)
    },

    async findMarksByUserId(handle, userId) {
      return await personalMarkRepository.findMarksByUserId(handle, userId)
    },

    async addToUser(handle, userId, markId, givenByUserId) {
      const mark = await markService.getById(handle, markId)
      const personalMark = await personalMarkRepository.create(handle, userId, mark.id, givenByUserId)

      const { totalMarkWeight, isSuspended } = await findActiveMarkStatus(handle, userId)
      const isSuspension = mark.weight >= SUSPENSION_MARK_WEIGHT
      const isIndefiniteSuspension = isSuspension && mark.duration >= INDEFINITE_SUSPENSION_DURATION
      const endsAt = isIndefiniteSuspension ? null : getPunishmentExpiryDate(personalMark.createdAt, mark.duration)

      await notificationService.send(handle, {
        definition: MARK_NOTIFICATION,
        recipientUserIds: [userId],
        data: {
          mark,
          totalMarkWeight,
          isSuspension,
          isSuspended,
          endsAt,
        },
      })

      return personalMark
    },

    async listVisibleInformationForUser(handle, userId) {
      const personalMarks = await personalMarkRepository.findManyByUserId(handle, userId)
      const marks = await markService.findMany(handle, {
        byId: personalMarks.map(({ markId }) => markId),
      })

      return personalMarks.map(({ givenById: _, ...personalMark }): VisiblePersonalMarkDetails => {
        const mark = marks.find((mark) => mark.id === personalMark.markId)

        if (!mark) {
          throw new NotFoundError(`Mark(ID=${personalMark.markId}) not found`)
        }

        return {
          mark,
          personalMark,
        }
      })
    },

    async removeFromUser(handle, userId, markId) {
      const personalMark = await personalMarkRepository.delete(handle, userId, markId)
      if (!personalMark) {
        throw new NotFoundError(`PersonalMark(UserID=${userId}, MarkID=${markId}) not found`)
      }
      return personalMark
    },

    async countUsersByMarkId(handle, markId) {
      return await personalMarkRepository.countUsersByMarkId(handle, markId)
    },

    async findPunishmentByUserId(handle, userId) {
      const { totalMarkWeight, isSuspended } = await findActiveMarkStatus(handle, userId)

      if (isSuspended) {
        return { delay: 0, suspended: true }
      }

      if (totalMarkWeight >= 3) {
        return { delay: 24, suspended: false }
      }

      if (totalMarkWeight === 2) {
        return { delay: 4, suspended: false }
      }

      if (totalMarkWeight === 1) {
        return { delay: 1, suspended: false }
      }

      return null
    },
  }
}
