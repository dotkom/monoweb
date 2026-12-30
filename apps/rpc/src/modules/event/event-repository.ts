import { type DBHandle, type Prisma, sql } from "@dotkomonline/db"
import type { AttendanceId } from "./attendance"
import {
  type BaseEvent,
  BaseEventSchema,
  type DeregisterReason,
  DeregisterReasonSchema,
  type DeregisterReasonWithEvent,
  DeregisterReasonWithEventSchema,
  type DeregisterReasonWrite,
  type Event,
  type EventFilterQuery,
  type EventId,
  EventSchema,
  type EventSummary,
  EventSummarySchema,
  EventWithFeedbackFormSchema,
  type EventWrite,
  type ActiveFeaturedPriority,
  ActiveFeaturedPrioritySchema,
  type FeaturedPriority,
} from "./event"
import type { CompanyId } from "../company/company"
import type { GroupId } from "../group/group"
import type { UserId } from "../user/user"
import { getCurrentUTC, snakeCaseToCamelCase } from "@dotkomonline/utils"
import invariant from "tiny-invariant"
import z from "zod"
import { parseOrReport } from "../../invariant"
import { type Pageable, pageQuery } from "@dotkomonline/utils"

const EVENT_INCLUDE = {
  colorPalette: true,
  companies: {
    include: {
      company: true,
    },
  },
  hostingGroups: {
    include: {
      group: {
        include: {
          roles: true,
        },
      },
    },
  },
} as const satisfies Prisma.EventInclude

type EventData = EventWrite & Pick<Event, "colorPalette">

export interface EventRepository {
  create(handle: DBHandle, data: EventData): Promise<Event>
  update(handle: DBHandle, eventId: EventId, data: Partial<EventData>): Promise<Event>
  updateEventAttendance(handle: DBHandle, eventId: EventId, attendanceId: AttendanceId): Promise<Event>
  updateEventParent(handle: DBHandle, eventId: EventId, parentEventId: EventId | null): Promise<Event>
  /**
   * Soft-delete an event by setting its status to "DELETED".
   */
  delete(handle: DBHandle, eventId: EventId): Promise<Event>
  findById(handle: DBHandle, eventId: EventId, options?: { includeDeleted?: boolean }): Promise<Event | null>
  findByAttendanceId(handle: DBHandle, attendanceId: AttendanceId): Promise<Event | null>
  /**
   * Find events based on a set of search criteria.
   *
   * You can query events by their IDs (for multiple events), start date range, search term, event type, and the companies or groups organizing the event.
   *
   * The following describes the filters in a "predicate logic" style:
   *
   * @example
   * ```ts
   * AND(
   *   id IN byId,
   *   start >= byStartDate.min,
   *   start <= byStartDate.max,
   *   title CONTAINS bySearchTerm,
   *   type IN byEventType,
   *   OR(
   *     companies.companyId IN byOrganizingCompany,
   *     hostingGroups.groupId IN byOrganizingGroup
   *   )
   * )
   * ```
   *
   * NOTE: Yes, this is a monster query, but if - a future developer find it slow, you should probably look into finding
   * the right indexing strategy rather than rewrite or split up this query. OnlineWeb has relatively little data, and
   * as such this query should be performant enough with good indexing.
   */
  findMany(handle: DBHandle, query: EventFilterQuery, page: Pageable): Promise<Event[]>
  findManySummary(handle: DBHandle, query: EventFilterQuery, page: Pageable): Promise<EventSummary[]>

  findIdsByAttendingUserId(handle: DBHandle, attendingUserId: UserId, registeredOnly?: boolean): Promise<EventId[]>
  findByParentEventId(
    handle: DBHandle,
    parentEventId: EventId,
    query: Pick<EventFilterQuery, "orderBy">
  ): Promise<Event[]>
  findEventsWithUnansweredFeedbackFormByUserId(handle: DBHandle, userId: UserId): Promise<EventWithFeedbackFormSchema[]>
  findManyDeregisterReasonsWithEvent(handle: DBHandle, page: Pageable): Promise<DeregisterReasonWithEvent[]>
  // This cannot use `Pageable` due to raw query needing numerical offset and not cursor based pagination
  findFeaturedEvents(
    handle: DBHandle,
    query: EventFilterQuery,
    offset: number,
    limit: number,
    userId: UserId | null,
    excludeAttendedByUser?: boolean
  ): Promise<BaseEvent[]>

  addEventHostingGroups(handle: DBHandle, eventId: EventId, hostingGroupIds: Set<GroupId>): Promise<void>
  deleteEventHostingGroups(handle: DBHandle, eventId: EventId, hostingGroupIds: Set<GroupId>): Promise<void>
  addEventCompanies(handle: DBHandle, eventId: EventId, companyIds: Set<CompanyId>): Promise<void>
  deleteEventCompanies(handle: DBHandle, eventId: EventId, companyIds: Set<CompanyId>): Promise<void>

  createDeregisterReason(handle: DBHandle, data: DeregisterReasonWrite): Promise<DeregisterReason>

  listFeaturedPriorities(handle: DBHandle, now: Date): Promise<ActiveFeaturedPriority[]>
  createFeaturedPriority(
    handle: DBHandle,
    eventId: EventId,
    priority: FeaturedPriority,
    lastUpdatedByUserId: UserId
  ): Promise<void>
  updateFeaturedPriority(
    handle: DBHandle,
    priorityId: string,
    data: Partial<FeaturedPriority> & { deletedAt?: Date },
    lastUpdatedByUserId: UserId
  ): Promise<void>
}

export function getEventRepository(): EventRepository {
  return {
    async create(handle, data) {
      const { colorPalette, ...eventData } = data
      const createData: Prisma.EventUncheckedCreateInput = eventData

      if (colorPalette !== null) {
        createData.colorPalette = {
          create: colorPalette,
        }
      }

      const row = await handle.event.create({
        data: createData,
      })

      const event = await this.findById(handle, row.id)
      invariant(event !== null, "Event should exist within same transaction after creation")

      return event
    },

    async update(handle, eventId, data) {
      const { colorPalette, ...eventData } = data
      const updateData: Prisma.EventUncheckedUpdateInput = eventData

      if (colorPalette !== undefined && colorPalette !== null) {
        updateData.colorPalette = {
          upsert: {
            create: colorPalette,
            update: colorPalette,
          },
        }
      }

      const row = await handle.event.update({
        where: {
          id: eventId,
        },
        data: updateData,
      })

      // The image may never have had a palette, so there may be no row to delete.
      if (colorPalette === null) {
        await handle.imageColorPalette.deleteMany({
          where: {
            eventId,
          },
        })
      }

      const event = await this.findById(handle, row.id)
      invariant(event !== null, "Event should exist within same transaction after update")

      return event
    },

    async delete(handle, eventId) {
      const row = await handle.event.update({
        where: { id: eventId },
        data: { status: "DELETED" },
      })
      const event = await this.findById(handle, row.id, { includeDeleted: true })
      invariant(event !== null, "Event should exist within same transaction after deletion")
      return event
    },

    async findMany(handle, query, page) {
      const events = await handle.event.findMany({
        ...pageQuery(page),
        orderBy: {
          start: query.orderBy ?? "desc",
        },
        where: {
          AND: [
            {
              status: query.byStatus?.length
                ? {
                    in: query.byStatus,
                  }
                : "PUBLIC",
              start: {
                gte: query.byStartDate?.min ?? undefined,
                lte: query.byStartDate?.max ?? undefined,
              },
              end: {
                gte: query.byEndDate?.min ?? undefined,
                lte: query.byEndDate?.max ?? undefined,
              },
              title:
                query.bySearchTerm !== null
                  ? {
                      contains: query.bySearchTerm,
                      mode: "insensitive",
                    }
                  : undefined,
              id:
                query.byId && query.byId.length > 0
                  ? {
                      in: query.byId,
                    }
                  : undefined,
              type:
                query.byType && query.byType.length > 0
                  ? {
                      in: query.byType,
                    }
                  : undefined,
              visibility:
                query.byVisibility && query.byVisibility.length > 0
                  ? {
                      in: query.byVisibility,
                    }
                  : undefined,
              parentId: query.excludingChildEvents
                ? {
                    equals: null,
                  }
                : undefined,
            },
            {
              OR: [
                {
                  companies:
                    query.byOrganizingCompany && query.byOrganizingCompany.length > 0
                      ? { some: { companyId: { in: query.byOrganizingCompany } } }
                      : undefined,
                },
                {
                  hostingGroups:
                    query.byOrganizingGroup && query.byOrganizingGroup.length > 0
                      ? { some: { groupId: { in: query.byOrganizingGroup } } }
                      : undefined,
                },
              ],
            },
            {
              hostingGroups: query.excludingOrganizingGroup
                ? {
                    none: {
                      groupId: { in: query.excludingOrganizingGroup },
                    },
                  }
                : undefined,
              type: {
                notIn: query.excludingType ?? [],
              },
              visibility: {
                notIn: query.excludingVisibility ?? ["AUTHENTICATED", "COMMITTEE_ONLY"],
              },
            },
            {
              feedbackForm: query.byHasFeedbackForm
                ? {
                    isNot: null,
                  }
                : query.byHasFeedbackForm === false
                  ? {
                      is: null,
                    }
                  : undefined,
            },
          ],
        },
        include: EVENT_INCLUDE,
      })

      return events.map((event) =>
        parseOrReport(EventSchema, {
          ...event,
          companies: event.companies.map((c) => c.company),
          hostingGroups: event.hostingGroups.map((g) => g.group),
        })
      )
    },

    async findManySummary(handle, query, page) {
      const events = await handle.event.findMany({
        ...pageQuery(page),
        orderBy: {
          start: query.orderBy ?? "desc",
        },
        select: {
          id: true,
          title: true,
          start: true,
          end: true,
          type: true,
          visibility: true,
          status: true,
          imageUrl: true,
          parentId: true,
          attendanceId: true,
          locationTitle: true,
        },
        where: {
          AND: [
            {
              status: query.byStatus?.length
                ? {
                    in: query.byStatus,
                  }
                : "PUBLIC",
              start: {
                gte: query.byStartDate?.min ?? undefined,
                lte: query.byStartDate?.max ?? undefined,
              },
              end: {
                gte: query.byEndDate?.min ?? undefined,
                lte: query.byEndDate?.max ?? undefined,
              },
              title:
                query.bySearchTerm !== null
                  ? {
                      contains: query.bySearchTerm,
                      mode: "insensitive",
                    }
                  : undefined,
              id:
                query.byId && query.byId.length > 0
                  ? {
                      in: query.byId,
                    }
                  : undefined,
              type:
                query.byType && query.byType.length > 0
                  ? {
                      in: query.byType,
                    }
                  : undefined,
              visibility:
                query.byVisibility && query.byVisibility.length > 0
                  ? {
                      in: query.byVisibility,
                    }
                  : undefined,
            },
            {
              OR: [
                {
                  companies:
                    query.byOrganizingCompany && query.byOrganizingCompany.length > 0
                      ? { some: { companyId: { in: query.byOrganizingCompany } } }
                      : undefined,
                },
                {
                  hostingGroups:
                    query.byOrganizingGroup && query.byOrganizingGroup.length > 0
                      ? { some: { groupId: { in: query.byOrganizingGroup } } }
                      : undefined,
                },
              ],
            },
            {
              hostingGroups: query.excludingOrganizingGroup
                ? {
                    none: {
                      groupId: { in: query.excludingOrganizingGroup },
                    },
                  }
                : undefined,
              type: {
                notIn: query.excludingType ?? [],
              },
              visibility: {
                notIn: query.excludingVisibility ?? ["AUTHENTICATED", "COMMITTEE_ONLY"],
              },
            },
            {
              feedbackForm: query.byHasFeedbackForm
                ? {
                    isNot: null,
                  }
                : query.byHasFeedbackForm === false
                  ? {
                      is: null,
                    }
                  : undefined,
            },
          ],
        },
      })

      return events.map((event) => parseOrReport(EventSummarySchema, event))
    },

    async findByParentEventId(handle, parentEventId, query) {
      const events = await handle.event.findMany({
        where: {
          parentId: parentEventId,
          status: {
            not: "DELETED",
          },
        },
        include: EVENT_INCLUDE,
        orderBy: {
          start: query.orderBy ?? "desc",
        },
      })
      return events.map((event) =>
        parseOrReport(EventSchema, {
          ...event,
          companies: event.companies.map((c) => c.company),
          hostingGroups: event.hostingGroups.map((g) => g.group),
        })
      )
    },

    async findById(handle, eventId, { includeDeleted = false } = {}) {
      const event = await handle.event.findUnique({
        where: {
          id: eventId,
          status: includeDeleted ? undefined : { not: "DELETED" },
        },
        include: EVENT_INCLUDE,
      })
      if (event === null) {
        return null
      }
      return parseOrReport(EventSchema, {
        ...event,
        companies: event?.companies.map((c) => c.company) ?? [],
        hostingGroups: event?.hostingGroups.map((g) => g.group) ?? [],
      })
    },

    async findByAttendanceId(handle, attendanceId) {
      const event = await handle.event.findFirst({
        where: { attendanceId, status: { not: "DELETED" } },
        include: EVENT_INCLUDE,
      })
      if (event === null) {
        return null
      }
      return parseOrReport(EventSchema, {
        ...event,
        companies: event?.companies.map((c) => c.company) ?? [],
        hostingGroups: event?.hostingGroups.map((g) => g.group) ?? [],
      })
    },

    async findIdsByAttendingUserId(handle, userId, registeredOnly = false) {
      const attendees = await handle.attendee.findMany({
        where: {
          userId,
          registeredAt: registeredOnly ? { not: null } : undefined,
        },
        include: {
          attendance: {
            include: {
              events: {
                select: {
                  id: true,
                },
              },
            },
          },
        },
      })
      if (attendees.length === 0) {
        return []
      }
      return attendees.flatMap((attendee) => attendee.attendance.events.map((event) => event.id))
    },

    async findFeaturedEvents(handle, query, offset, limit, userId, excludeAttendedByUser = false) {
      const events = await handle.$queryRawTyped(
        sql.findFeaturedEvents(
          offset,
          limit,
          query.byStatus?.length ? query.byStatus : ["PUBLIC"],
          query.byStartDate?.min ?? null,
          query.byStartDate?.max ?? null,
          query.byEndDate?.min ?? null,
          query.byEndDate?.max ?? null,
          query.bySearchTerm ?? null,
          query.byId ?? [],
          query.byType ?? [],
          query.excludingChildEvents ?? false,
          query.byOrganizingCompany ?? [],
          query.byOrganizingGroup ?? [],
          query.excludingOrganizingGroup ?? [],
          query.excludingType ?? [],
          query.byHasFeedbackForm ?? null,
          userId,
          excludeAttendedByUser,
          query.excludingVisibility ?? ["AUTHENTICATED", "COMMITTEE_ONLY"],
          query.byVisibility ?? []
        )
      )

      return parseOrReport(
        z.preprocess((data) => snakeCaseToCamelCase(data), BaseEventSchema.array()),
        events
      )
    },

    async addEventHostingGroups(handle, eventId, hostingGroupIds) {
      await handle.eventHostingGroup.createMany({
        data: hostingGroupIds
          .values()
          .map((groupId) => ({ eventId, groupId }))
          .toArray(),
      })
    },

    async addEventCompanies(handle, eventId, companyIds) {
      await handle.eventCompany.createMany({
        data: companyIds
          .values()
          .map((companyId) => ({ eventId, companyId }))
          .toArray(),
      })
    },

    async deleteEventHostingGroups(handle, eventId, hostingGroupIds) {
      await handle.eventHostingGroup.deleteMany({
        where: {
          eventId,
          groupId: { in: Array.from(hostingGroupIds.values()) },
        },
      })
    },

    async deleteEventCompanies(handle, eventId, companyIds) {
      await handle.eventCompany.deleteMany({
        where: {
          eventId,
          companyId: { in: Array.from(companyIds.values()) },
        },
      })
    },

    async updateEventAttendance(handle, eventId, attendanceId) {
      const row = await handle.event.update({
        where: { id: eventId },
        data: { attendanceId },
      })
      const event = await this.findById(handle, row.id)
      invariant(event !== null, "Event should exist within same transaction after updating attendance")
      return event
    },

    async updateEventParent(handle, eventId, parentEventId) {
      const row = await handle.event.update({
        where: { id: eventId },
        data: { parentId: parentEventId },
      })
      const event = await this.findById(handle, row.id)
      invariant(event !== null, "Event should exist within same transaction after updating parent")
      return event
    },

    async findEventsWithUnansweredFeedbackFormByUserId(handle, userId) {
      const now = getCurrentUTC()

      const events = await handle.event.findMany({
        where: {
          AND: [
            {
              feedbackForm: {
                answerDeadline: {
                  gte: now,
                },
                answers: {
                  none: {
                    attendee: {
                      userId,
                    },
                  },
                },
              },
            },
            {
              attendance: {
                attendees: {
                  some: {
                    userId,
                    attendedAt: {
                      not: null,
                    },
                  },
                },
              },
              end: {
                lt: now,
              },
            },
          ],
        },
        include: {
          ...EVENT_INCLUDE,
          feedbackForm: {
            include: {
              questions: {
                include: {
                  options: true,
                },
              },
            },
            omit: {
              publicResultsToken: true,
            },
          },
        },
        orderBy: {
          start: "asc",
        },
      })

      return events.map((event) =>
        parseOrReport(EventWithFeedbackFormSchema, {
          ...event,
          companies: event.companies.map((c) => c.company),
          hostingGroups: event.hostingGroups.map((g) => g.group),
          feedbackForm: event.feedbackForm,
        })
      )
    },

    async createDeregisterReason(handle, data) {
      const row = await handle.deregisterReason.create({
        data,
      })

      return parseOrReport(DeregisterReasonSchema, row)
    },

    async findManyDeregisterReasonsWithEvent(handle, page) {
      const rows = await handle.deregisterReason.findMany({
        ...pageQuery(page),
        orderBy: {
          createdAt: "desc",
        },
        include: {
          event: {
            include: EVENT_INCLUDE,
          },
        },
      })

      return rows.map((row) => {
        const { event, ...rest } = row
        let linkedEvent = null

        if (event !== null) {
          linkedEvent = {
            ...event,
            companies: event.companies.map((eventCompany) => eventCompany.company),
            hostingGroups: event.hostingGroups.map((eventHostingGroup) => eventHostingGroup.group),
          }
        }

        const deregisterReason = {
          event: linkedEvent,
          ...rest,
        }

        return parseOrReport(DeregisterReasonWithEventSchema, deregisterReason)
      })
    },

    async listFeaturedPriorities(handle, now) {
      const rows = await handle.eventFeaturedPriority.findMany({
        where: {
          deletedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        include: {
          event: {
            select: {
              title: true,
            },
          },
        },
        orderBy: {
          expiresAt: "asc",
        },
      })

      const priorities = rows.map(({ id, eventId, expiresAt, event }) => {
        return { id, eventId, expiresAt, title: event.title }
      })

      return parseOrReport(ActiveFeaturedPrioritySchema.array(), priorities)
    },

    async createFeaturedPriority(handle, eventId, priority, lastUpdatedByUserId) {
      await handle.eventFeaturedPriority.create({
        data: {
          eventId,
          ...priority,
          lastUpdatedByUserId,
        },
      })
    },

    async updateFeaturedPriority(handle, priorityId, data, lastUpdatedByUserId) {
      await handle.eventFeaturedPriority.update({
        where: {
          id: priorityId,
        },
        data: {
          ...data,
          lastUpdatedByUserId,
        },
      })
    },
  }
}
