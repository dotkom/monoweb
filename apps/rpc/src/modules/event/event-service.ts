import { addHours, isBefore, min } from "date-fns"
import type { S3Client } from "@aws-sdk/client-s3"
import type { PresignedPost } from "@aws-sdk/s3-presigned-post"
import type { DBHandle } from "@dotkomonline/db"
import { createImagePaletteReader } from "../../lib/image-palette"
import type { AttendanceId } from "./attendance"
import {
  type BaseEvent,
  type DeregisterReason,
  type DeregisterReasonWithEvent,
  type DeregisterReasonWrite,
  type Event,
  type EventFilterQuery,
  type EventId,
  type EventSummary,
  type EventWithFeedbackFormSchema,
  type EventWrite,
  EVENT_IMAGE_MAX_SIZE_KIB,
  MAX_ACTIVE_FEATURED_PRIORITIES,
  FEATURED_PRIORITY_DURATION_HOURS,
  FeaturedPrioritySettingsSchema,
  type ActiveFeaturedPriority,
  type FeaturedPrioritySettings,
  getEventContactEmails,
} from "./event"
import { COMMITTEE_AFFILIATIONS } from "../authorization-service"
import type { CompanyId } from "../company/company"
import type { GroupId } from "../group/group"
import type { UserId } from "../user/user"
import type { ContactMessage } from "../email/email"
import type { EmailService } from "../email/email-service"
import { emails } from "../email/email-template"
import type { UserService } from "../user/user-service"
import {
  createAbsoluteEventPageUrl,
  createAbsoluteUserProfileUrl,
  createS3PresignedPost,
  formatEmailSubject,
  getCurrentUTC,
  slugify,
} from "@dotkomonline/utils"
import { FailedPreconditionError, InvalidArgumentError, NotFoundError } from "../../error"
import { canViewEvent } from "../../permissions/event-permissions"
import type { AffiliatedPrincipalWithSubject } from "../../permissions/principal"
import type { ImagePalette, Pageable } from "@dotkomonline/utils"
import type { EventRepository } from "./event-repository"

const COMMITTEE_AFFILIATION_SET = new Set<string>(COMMITTEE_AFFILIATIONS)
const EVENT_UPLOAD_PREFIX = "event/"

export interface EventService {
  createEvent(handle: DBHandle, data: EventWrite): Promise<Event>
  /**
   * Soft-delete an event by setting its status to `DELETED`.
   */
  deleteEvent(handle: DBHandle, eventId: EventId): Promise<Event>
  updateEvent(handle: DBHandle, eventId: EventId, data: Partial<EventWrite>): Promise<Event>
  updateEventOrganizers(
    handle: DBHandle,
    eventId: EventId,
    hostingGroups: Set<GroupId>,
    companies: Set<CompanyId>
  ): Promise<Event>
  updateEventAttendance(handle: DBHandle, eventId: EventId, attendanceId: AttendanceId): Promise<Event>
  updateEventParent(handle: DBHandle, eventId: EventId, parentEventId: EventId | null): Promise<Event>
  findEvents(handle: DBHandle, query: EventFilterQuery, page?: Pageable): Promise<Event[]>
  findEventSummaries(handle: DBHandle, query: EventFilterQuery, page?: Pageable): Promise<EventSummary[]>
  findEventsByAttendingUserId(
    handle: DBHandle,
    userId: UserId,
    query: EventFilterQuery,
    page?: Pageable,
    registeredOnly?: boolean
  ): Promise<Event[]>
  findEventSummariesByAttendingUserId(
    handle: DBHandle,
    userId: UserId,
    query: EventFilterQuery,
    page?: Pageable,
    registeredOnly?: boolean
  ): Promise<EventSummary[]>
  findByParentEventId(
    handle: DBHandle,
    parentEventId: EventId,
    query: Pick<EventFilterQuery, "orderBy">
  ): Promise<Event[]>
  findEventById(handle: DBHandle, eventId: EventId): Promise<Event | null>
  findEventsWithUnansweredFeedbackFormByUserId(handle: DBHandle, userId: UserId): Promise<EventWithFeedbackFormSchema[]>
  findFeaturedEvents(
    handle: DBHandle,
    query: EventFilterQuery,
    offset: number,
    limit: number,
    userId: UserId | null,
    excludeAttendedByUser?: boolean
  ): Promise<BaseEvent[]>
  /**
   * Get an event by its id
   *
   * @throws {NotFoundError} if the event does not exist
   */
  getEventById(handle: DBHandle, eventId: EventId): Promise<Event>
  getByAttendanceId(handle: DBHandle, attendanceId: AttendanceId): Promise<Event>
  findByAttendanceId(handle: DBHandle, attendanceId: AttendanceId): Promise<Event | null>
  createDeregisterReason(handle: DBHandle, data: DeregisterReasonWrite): Promise<DeregisterReason>
  findManyDeregisterReasonsWithEvent(handle: DBHandle, page: Pageable): Promise<DeregisterReasonWithEvent[]>

  listFeaturedPriorities(handle: DBHandle): Promise<ActiveFeaturedPriority[]>
  setFeaturedPriority(
    handle: DBHandle,
    eventId: EventId,
    data: FeaturedPrioritySettings | null,
    updatedByUserId: UserId
  ): Promise<void>

  sendContactMessage(
    handle: DBHandle,
    eventId: EventId,
    principal: AffiliatedPrincipalWithSubject,
    message: ContactMessage
  ): Promise<void>

  createFileUpload(filename: string, contentType: string, createdByUserId: UserId): Promise<PresignedPost>
}

export function getEventService(
  eventRepository: EventRepository,
  userService: UserService,
  emailService: EmailService,
  s3Client: S3Client,
  s3BucketName: string,
  cloudFrontUrl: string,
  webOrigin: string
): EventService {
  const readImagePalette = createImagePaletteReader(cloudFrontUrl, EVENT_UPLOAD_PREFIX)

  return {
    async createEvent(handle, data) {
      const colorPalette = await readImagePalette(data.imageUrl)

      return eventRepository.create(handle, {
        ...data,
        colorPalette,
      })
    },

    async deleteEvent(handle, eventId) {
      return await eventRepository.delete(handle, eventId)
    },

    async updateEvent(handle, eventId, data) {
      let colorPalette: ImagePalette | null | undefined

      if (data.imageUrl === null) {
        colorPalette = null
      } else if (data.imageUrl !== undefined) {
        const event = await this.getEventById(handle, eventId)

        if (event.imageUrl !== data.imageUrl || event.colorPalette === null) {
          colorPalette = await readImagePalette(data.imageUrl)
        }
      }

      return eventRepository.update(handle, eventId, {
        ...data,
        colorPalette,
      })
    },

    async findEvents(handle, query, page) {
      return await eventRepository.findMany(handle, query, page ?? { take: 20 })
    },

    async findEventSummaries(handle, query, page) {
      return await eventRepository.findManySummary(handle, query, page ?? { take: 20 })
    },

    async findByParentEventId(handle, parentEventId, query) {
      return await eventRepository.findByParentEventId(handle, parentEventId, query)
    },

    async findEventById(handle, eventId) {
      return await eventRepository.findById(handle, eventId)
    },

    async findEventsWithUnansweredFeedbackFormByUserId(handle, userId) {
      return await eventRepository.findEventsWithUnansweredFeedbackFormByUserId(handle, userId)
    },

    async findFeaturedEvents(handle, query, offset, limit, userId, excludeAttendedByUser) {
      return await eventRepository.findFeaturedEvents(handle, query, offset, limit, userId, excludeAttendedByUser)
    },

    async getEventById(handle, eventId) {
      const event = await eventRepository.findById(handle, eventId)
      if (!event) {
        throw new NotFoundError(`Event(ID=${eventId}) not found`)
      }
      return event
    },

    async findByAttendanceId(handle, attendanceId) {
      return await eventRepository.findByAttendanceId(handle, attendanceId)
    },

    async getByAttendanceId(handle, attendanceId) {
      const event = await eventRepository.findByAttendanceId(handle, attendanceId)
      if (event === null) {
        throw new NotFoundError(`Event(AttendanceId=${attendanceId}) not found`)
      }
      return event
    },

    async findEventsByAttendingUserId(handle, userId, query, page) {
      const eventIds = await eventRepository.findIdsByAttendingUserId(handle, userId)
      if (eventIds.length === 0) {
        return []
      }

      return await eventRepository.findMany(
        handle,
        {
          ...query,
          byId: eventIds.concat(...(query.byId ?? [])),
        },
        page ?? { take: 20 }
      )
    },

    async findEventSummariesByAttendingUserId(handle, userId, query, page, registeredOnly) {
      const eventIds = await eventRepository.findIdsByAttendingUserId(handle, userId, registeredOnly)
      if (eventIds.length === 0) {
        return []
      }

      return await eventRepository.findManySummary(
        handle,
        {
          ...query,
          byId: eventIds.concat(...(query.byId ?? [])),
        },
        page ?? { take: 20 }
      )
    },

    async updateEventOrganizers(handle, eventId, hostingGroups, companies) {
      const hasCommitteeOrganizer = [...hostingGroups].some((groupId) => COMMITTEE_AFFILIATION_SET.has(groupId))

      if (!hasCommitteeOrganizer) {
        throw new InvalidArgumentError(`Event(ID=${eventId}) must have at least one committee organizer`)
      }

      const event = await this.getEventById(handle, eventId)
      // The easiest way to determine which elements to add and remove is to use basic set theory. The difference of a
      // set A from B (A - B) is the set of elements that are in A, but not in B.
      const eventHostingGroups = new Set(event.hostingGroups.map((it) => it.slug))
      await eventRepository.addEventHostingGroups(handle, eventId, hostingGroups.difference(eventHostingGroups))
      await eventRepository.deleteEventHostingGroups(handle, eventId, eventHostingGroups.difference(hostingGroups))

      const eventCompanies = new Set(event.companies.map((it) => it.id))
      await eventRepository.addEventCompanies(handle, eventId, companies.difference(eventCompanies))
      await eventRepository.deleteEventCompanies(handle, eventId, eventCompanies.difference(companies))

      return await this.getEventById(handle, eventId)
    },

    async updateEventAttendance(handle, eventId, attendanceId) {
      const event = await this.getEventById(handle, eventId)
      return await eventRepository.updateEventAttendance(handle, event.id, attendanceId)
    },

    async updateEventParent(handle, eventId, parentEventId) {
      if (parentEventId === eventId) {
        throw new FailedPreconditionError(`Event(ID=${eventId}) cannot be assigned itself as a parent.`)
      }
      const event = await this.getEventById(handle, eventId)

      if (parentEventId === null) {
        return await eventRepository.updateEventParent(handle, event.id, null)
      }

      const childEvents = await eventRepository.findByParentEventId(handle, event.id, { orderBy: "asc" })

      if (childEvents.length > 0) {
        throw new FailedPreconditionError(
          `Event(ID=${event.id}) cannot be assigned a parent, as it already has child events.`
        )
      }

      const parentEvent = await this.getEventById(handle, parentEventId)

      // NOTE: This check ensures two things:
      // 1. that we do not create circular references
      // 2. that the max-height of the event tree is 2 (aka, only one level of nesting)
      if (parentEvent.parentId !== null) {
        throw new FailedPreconditionError(
          `Event(ID=${event.id}) cannot be assigned parent, as parent Event(ID=${parentEvent.id}) already has a parent.`
        )
      }

      return await eventRepository.updateEventParent(handle, event.id, parentEvent.id)
    },

    async createDeregisterReason(handle, data) {
      return await eventRepository.createDeregisterReason(handle, data)
    },

    async findManyDeregisterReasonsWithEvent(handle, page) {
      return await eventRepository.findManyDeregisterReasonsWithEvent(handle, page)
    },

    async listFeaturedPriorities(handle) {
      return await eventRepository.listFeaturedPriorities(handle, getCurrentUTC())
    },

    async setFeaturedPriority(handle, eventId, data, updatedByUserId) {
      if (data !== null && !FeaturedPrioritySettingsSchema.safeParse(data).success) {
        throw new InvalidArgumentError(`Event(ID=${eventId}) has an invalid featured priority duration`)
      }

      const event = await this.getEventById(handle, eventId)

      const now = getCurrentUTC()
      const priorities = await eventRepository.listFeaturedPriorities(handle, now)
      const existingPriority = priorities.find((priority) => priority.eventId === eventId)

      if (data === null) {
        if (existingPriority !== undefined) {
          await eventRepository.updateFeaturedPriority(handle, existingPriority.id, { deletedAt: now }, updatedByUserId)
        }

        return
      }

      if (event.status !== "PUBLIC" || !isBefore(now, event.end)) {
        throw new InvalidArgumentError(`Event(ID=${eventId}) must be published and not ended to be prioritized`)
      }

      const otherPriorities = priorities.filter((priority) => priority.eventId !== eventId)

      if (otherPriorities.length >= MAX_ACTIVE_FEATURED_PRIORITIES) {
        throw new InvalidArgumentError(
          `Event(ID=${eventId}) cannot be prioritized, as the limit of ${MAX_ACTIVE_FEATURED_PRIORITIES} active priorities has been reached`
        )
      }

      const expiresAt = min([event.end, addHours(now, FEATURED_PRIORITY_DURATION_HOURS[data.duration])])

      if (existingPriority !== undefined) {
        await eventRepository.updateFeaturedPriority(handle, existingPriority.id, { expiresAt }, updatedByUserId)

        return
      }

      await eventRepository.createFeaturedPriority(handle, eventId, { expiresAt }, updatedByUserId)
    },

    async sendContactMessage(handle, eventId, principal, message) {
      const user = await userService.getById(handle, principal.subject)

      if (user.email === null) {
        throw new InvalidArgumentError(`User(ID=${user.id}) does not have an email address`)
      }

      const event = await this.getEventById(handle, eventId)

      if (event.status !== "PUBLIC" || !canViewEvent(principal, event.visibility)) {
        throw new NotFoundError(`Event(ID=${eventId}) not found`)
      }

      const recipients = getEventContactEmails(event)

      if (recipients.length === 0) {
        throw new InvalidArgumentError(`Event(ID=${eventId}) has no contact email addresses`)
      }

      const senderAndRecipients = [...new Set([user.email, ...recipients])]

      await emailService.send({
        to: senderAndRecipients,
        replyTo: senderAndRecipients,
        subject: formatEmailSubject(`Meldingen din angående ${event.title} er sendt!`),
        definition: emails.CONTACT_MESSAGE,
        data: {
          targetName: event.title,
          targetUrl: createAbsoluteEventPageUrl(webOrigin, event.id, event.title),
          event: {
            imageUrl: event.imageUrl,
            start: event.start.toISOString(),
          },
          firstName: user.name?.trim().split(/\s+/)[0] ?? null,
          name: user.name,
          profileUrl: createAbsoluteUserProfileUrl(webOrigin, user.username),
          title: message.title,
          body: message.body,
        },
      })
    },

    async createFileUpload(filename, contentType, createdByUserId) {
      const uuid = crypto.randomUUID()
      const key = `${EVENT_UPLOAD_PREFIX}${Date.now()}-${uuid}-${slugify(filename)}`

      return await createS3PresignedPost(s3Client, {
        bucket: s3BucketName,
        key,
        maxSizeKiB: EVENT_IMAGE_MAX_SIZE_KIB,
        contentType,
        createdByUserId,
      })
    },
  }
}
