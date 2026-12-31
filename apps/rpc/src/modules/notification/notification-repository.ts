import { type DBHandle, Prisma } from "@dotkomonline/db"
import { getCurrentUTC, type Pageable, pageQuery } from "@dotkomonline/utils"
import { parseOrReport } from "../../invariant"
import type { NotificationVisibility } from "../../permissions/notification-permissions"
import type { UserId } from "../user/user"
import {
  COMMITTEE_NOTIFICATION_TYPES,
  type Notification,
  type NotificationFilterQuery,
  type NotificationId,
  type NotificationManagement,
  NotificationManagementSchema,
  type NotificationRecipient,
  type NotificationRecipientEmail,
  NotificationRecipientEmailSchema,
  type NotificationRecipientFilterQuery,
  type NotificationRecipientListItem,
  NotificationRecipientListItemSchema,
  NotificationRecipientSchema,
  type NotificationRecipientSelection,
  NotificationRecipientSelectionSchema,
  type NotificationRecipientStats,
  NotificationSchema,
  type NotificationUpdate,
  type NotificationWrite,
  parseNotificationLink,
  serializeNotificationLink,
  type UserNotification,
  UserNotificationSchema,
} from "./notification"

export interface NotificationRepository {
  create(handle: DBHandle, data: NotificationWrite): Promise<NotificationManagement>
  update(handle: DBHandle, notificationId: NotificationId, data: NotificationUpdate): Promise<NotificationManagement>
  saveDraftRecipients(
    handle: DBHandle,
    notificationId: NotificationId,
    recipientSelection: NotificationRecipientSelection | null,
    updatedById: UserId
  ): Promise<NotificationManagement | null>
  publishDraft(
    handle: DBHandle,
    notificationId: NotificationId,
    data: {
      type: Notification["type"]
      expectedUpdatedAt: Date
      recipientSelection: NotificationRecipientSelection
      content: string
      sentAt: Date
      updatedById: UserId
    }
  ): Promise<NotificationManagement | null>
  delete(handle: DBHandle, notificationId: NotificationId): Promise<void>
  findById(handle: DBHandle, notificationId: NotificationId): Promise<NotificationManagement | null>
  findMany(
    handle: DBHandle,
    query: NotificationFilterQuery,
    page: Pageable,
    visibility: NotificationVisibility
  ): Promise<NotificationManagement[]>

  addRecipients(handle: DBHandle, notificationId: NotificationId, userIds: UserId[]): Promise<NotificationRecipient[]>
  removeRecipients(handle: DBHandle, notificationId: NotificationId, userIds: UserId[]): Promise<number>
  findRecipients(
    handle: DBHandle,
    notificationId: NotificationId,
    filters: NotificationRecipientFilterQuery,
    page: Pageable
  ): Promise<NotificationRecipientListItem[]>
  findRecipientEmails(
    handle: DBHandle,
    notificationId: NotificationId,
    userIds?: UserId[]
  ): Promise<NotificationRecipientEmail[]>
  getRecipientStats(handle: DBHandle, notificationId: NotificationId): Promise<NotificationRecipientStats>

  findManyForUser(handle: DBHandle, userId: UserId, page: Pageable): Promise<UserNotification[]>
  findForUser(handle: DBHandle, userId: UserId, notificationId: NotificationId): Promise<UserNotification | null>
  countUnreadForUser(handle: DBHandle, userId: UserId): Promise<number>
  markAsRead(handle: DBHandle, notificationId: NotificationId, userId: UserId): Promise<boolean>
  markAllAsRead(handle: DBHandle, userId: UserId): Promise<number>
}

const INCLUDE_ACTOR_GROUP = {
  actorGroup: {
    include: {
      roles: true,
    },
  },
} as const satisfies Prisma.NotificationInclude

type NotificationRow = Prisma.NotificationGetPayload<{ include: typeof INCLUDE_ACTOR_GROUP }>

function mapInboxNotification(row: NotificationRow): Notification {
  const {
    payloadType,
    payload,
    initialRecipientSelection: _initialRecipientSelection,
    draftRecipientSelection: _draftRecipientSelection,
    ...rest
  } = row

  return parseOrReport(NotificationSchema, {
    ...rest,
    link: parseNotificationLink({ payloadType, payload }),
  })
}

function mapManagedNotification(row: NotificationRow): NotificationManagement {
  const { payloadType, payload, initialRecipientSelection, draftRecipientSelection, ...rest } = row

  return parseOrReport(NotificationManagementSchema, {
    ...rest,
    link: parseNotificationLink({ payloadType, payload }),
    initialRecipientSelection:
      initialRecipientSelection === null
        ? null
        : parseOrReport(NotificationRecipientSelectionSchema, initialRecipientSelection),
    draftRecipientSelection:
      draftRecipientSelection === null
        ? null
        : parseOrReport(NotificationRecipientSelectionSchema, draftRecipientSelection),
  })
}

function buildWhereFromQuery(query: NotificationFilterQuery): Prisma.NotificationWhereInput {
  const where: Prisma.NotificationWhereInput = {}

  if (query.byType !== undefined && query.byType.length > 0) {
    where.type = {
      in: query.byType,
    }
  }

  if (query.byActorGroupId !== undefined && query.byActorGroupId.length > 0) {
    where.actorGroupId = {
      in: query.byActorGroupId,
    }
  }

  if (query.byLink !== undefined) {
    const linkColumns = serializeNotificationLink(query.byLink)
    where.payloadType = linkColumns.payloadType
    where.payload = linkColumns.payload
  }

  if (query.bySearchTerm !== undefined && query.bySearchTerm.length > 0) {
    where.title = {
      contains: query.bySearchTerm,
      mode: "insensitive",
    }
  }

  return where
}

export function getNotificationRepository(): NotificationRepository {
  return {
    async create(handle, data) {
      const { link, initialRecipientSelection, draftRecipientSelection, ...notificationData } = data

      const row = await handle.notification.create({
        data: {
          ...notificationData,
          ...serializeNotificationLink(link),
          initialRecipientSelection: initialRecipientSelection ?? Prisma.DbNull,
          draftRecipientSelection: draftRecipientSelection ?? Prisma.DbNull,
        },
        include: INCLUDE_ACTOR_GROUP,
      })

      return mapManagedNotification(row)
    },

    async update(handle, notificationId, data) {
      const row = await handle.notification.update({
        where: {
          id: notificationId,
        },
        data: {
          title: data.title,
          shortDescription: data.shortDescription,
          content: data.content,
          lastUpdatedById: data.lastUpdatedById,
        },
        include: INCLUDE_ACTOR_GROUP,
      })

      return mapManagedNotification(row)
    },

    async delete(handle, notificationId) {
      await handle.notification.delete({
        where: {
          id: notificationId,
        },
      })
    },

    async saveDraftRecipients(handle, notificationId, recipientSelection, updatedById) {
      const result = await handle.notification.updateMany({
        where: {
          id: notificationId,
          status: "DRAFT",
        },
        data: {
          draftRecipientSelection: recipientSelection ?? Prisma.DbNull,
          lastUpdatedById: updatedById,
        },
      })

      if (result.count === 0) {
        return null
      }

      return await this.findById(handle, notificationId)
    },

    async publishDraft(handle, notificationId, data) {
      const result = await handle.notification.updateMany({
        where: {
          id: notificationId,
          status: "DRAFT",
          updatedAt: data.expectedUpdatedAt,
        },
        data: {
          status: "SENT",
          type: data.type,
          sentAt: data.sentAt,
          content: data.content,
          initialRecipientSelection: data.recipientSelection,
          draftRecipientSelection: Prisma.DbNull,
          lastUpdatedById: data.updatedById,
        },
      })

      if (result.count === 0) {
        return null
      }

      return await this.findById(handle, notificationId)
    },

    async findById(handle, notificationId) {
      const row = await handle.notification.findUnique({
        where: {
          id: notificationId,
        },
        include: INCLUDE_ACTOR_GROUP,
      })

      if (row === null) {
        return null
      }

      return mapManagedNotification(row)
    },

    async findMany(handle, query, page, visibility) {
      const where = buildWhereFromQuery(query)

      if (visibility !== null) {
        const senders: Prisma.NotificationWhereInput[] = [
          {
            actorGroupId: {
              in: visibility.committeeIds,
            },
          },
        ]

        if (visibility.canViewInterestGroups) {
          senders.push({
            actorGroup: {
              type: "INTEREST_GROUP",
            },
          })
        }

        where.AND = {
          type: {
            in: COMMITTEE_NOTIFICATION_TYPES,
          },
          OR: senders,
        }
      }

      const rows = await handle.notification.findMany({
        ...pageQuery(page),
        where,
        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "desc",
          },
        ],
        include: INCLUDE_ACTOR_GROUP,
      })

      return rows.map(mapManagedNotification)
    },

    async addRecipients(handle, notificationId, userIds) {
      if (userIds.length === 0) {
        return []
      }

      // skipDuplicates lets us expand the recipient set later without failing on people who already received it.
      const rows = await handle.notificationRecipient.createManyAndReturn({
        data: userIds.map((userId) => ({
          notificationId,
          userId,
        })),
        skipDuplicates: true,
      })

      return parseOrReport(NotificationRecipientSchema.array(), rows)
    },

    async removeRecipients(handle, notificationId, userIds) {
      if (userIds.length === 0) {
        return 0
      }

      const result = await handle.notificationRecipient.deleteMany({
        where: {
          notificationId,
          userId: {
            in: userIds,
          },
        },
      })

      return result.count
    },

    async findRecipients(handle, notificationId, filters, page) {
      const rows = await handle.notificationRecipient.findMany({
        ...pageQuery(page),
        where: {
          notificationId,
          ...(filters.bySearchTerm !== undefined
            ? {
                user: {
                  name: {
                    contains: filters.bySearchTerm,
                    mode: "insensitive",
                  },
                },
              }
            : {}),
        },
        orderBy: [
          {
            user: {
              name: "asc",
            },
          },
          {
            id: "desc",
          },
        ],
        select: {
          id: true,
          notificationId: true,
          userId: true,
          user: {
            select: {
              id: true,
              name: true,
              imageUrl: true,
            },
          },
        },
      })

      return parseOrReport(NotificationRecipientListItemSchema.array(), rows)
    },

    async findRecipientEmails(handle, notificationId, userIds) {
      const recipients = await handle.notificationRecipient.findMany({
        where: {
          notificationId,
          userId:
            userIds === undefined
              ? undefined
              : {
                  in: userIds,
                },
        },
        select: {
          userId: true,
          user: {
            select: {
              email: true,
            },
          },
        },
      })
      const recipientEmails = recipients.flatMap((recipient) => {
        const email = recipient.user.email

        if (email === null) {
          return []
        }

        return [{ userId: recipient.userId, email }]
      })

      return parseOrReport(NotificationRecipientEmailSchema.array(), recipientEmails)
    },

    async getRecipientStats(handle, notificationId) {
      const totalCount = await handle.notificationRecipient.count({
        where: {
          notificationId,
        },
      })
      const readCount = await handle.notificationRecipient.count({
        where: {
          notificationId,
          readAt: {
            not: null,
          },
        },
      })

      return {
        totalCount,
        readCount,
        unreadCount: totalCount - readCount,
      }
    },

    async findForUser(handle, userId, notificationId) {
      const row = await handle.notificationRecipient.findFirst({
        where: {
          userId,
          notificationId,
          notification: {
            status: "SENT",
          },
        },
        include: {
          notification: {
            include: INCLUDE_ACTOR_GROUP,
          },
        },
      })

      if (row === null) {
        return null
      }

      return parseOrReport(UserNotificationSchema, {
        id: row.id,
        readAt: row.readAt,
        notification: mapInboxNotification(row.notification),
      })
    },

    async findManyForUser(handle, userId, page) {
      const rows = await handle.notificationRecipient.findMany({
        ...pageQuery(page),
        where: {
          userId,
          notification: {
            status: "SENT",
          },
        },
        orderBy: [
          {
            notification: {
              sentAt: "desc",
            },
          },
          {
            id: "desc",
          },
        ],
        include: {
          notification: {
            include: INCLUDE_ACTOR_GROUP,
          },
        },
      })

      return parseOrReport(
        UserNotificationSchema.array(),
        rows.map((row) => ({
          id: row.id,
          readAt: row.readAt,
          notification: mapInboxNotification(row.notification),
        }))
      )
    },

    async countUnreadForUser(handle, userId) {
      return await handle.notificationRecipient.count({
        where: {
          userId,
          readAt: null,
          notification: {
            status: "SENT",
          },
        },
      })
    },

    async markAsRead(handle, notificationId, userId) {
      const now = getCurrentUTC()

      const result = await handle.notificationRecipient.updateMany({
        where: {
          notificationId,
          userId,
          readAt: null,
          notification: {
            status: "SENT",
          },
        },
        data: {
          readAt: now,
        },
      })

      return result.count > 0
    },

    async markAllAsRead(handle, userId) {
      const now = getCurrentUTC()

      const result = await handle.notificationRecipient.updateMany({
        where: {
          userId,
          readAt: null,
          notification: {
            status: "SENT",
          },
        },
        data: {
          readAt: now,
        },
      })

      return result.count
    },
  }
}
