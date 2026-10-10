import type { S3Client } from "@aws-sdk/client-s3"
import type { PresignedPost } from "@aws-sdk/s3-presigned-post"
import type { DBHandle } from "@dotkomonline/db"
import type { Pageable } from "@dotkomonline/utils"
import { createS3PresignedPost, getCurrentUTC, slugify } from "@dotkomonline/utils"
import type { Configuration } from "../../configuration"
import { FailedPreconditionError, InvalidArgumentError, NotFoundError } from "../../error"
import { CommitteeGroupSlug } from "../authorization-service"
import { getGroupDisplayName, getInterestGroupAdminUrl, GroupTypeSchema, type GroupId } from "../group/group"
import type { GroupService } from "../group/group-service"
import { NotificationPayloadTypeSchema, NotificationTypeSchema } from "../notification/notification"
import type { NotificationService } from "../notification/notification-service"
import type { UserId } from "../user/user"
import type {
  RequestedSidequestWrite,
  SidequestFilterQuery,
  SidequestId,
  SidequestRegistration,
  SidequestRegistrationId,
  SidequestRequestId,
  SidequestRequestReviewWrite,
  SidequestRequestWrite,
  SidequestSummary,
  SidequestSummaryWithRequest,
  SidequestWrite,
} from "./sidequest"
import {
  isSidequestDeregistrationOpen,
  isSidequestRegistrationOpen,
  normalizeSidequestImageUrl,
  SIDEQUEST_IMAGE_MAX_SIZE_KIB,
  SidequestStatusSchema,
  validateSidequest,
} from "./sidequest"
import type { SidequestRepository } from "./sidequest-repository"

export interface SidequestService {
  create(handle: DBHandle, data: SidequestWrite, actorUserId: UserId): Promise<SidequestSummary>
  update(
    handle: DBHandle,
    sidequestId: SidequestId,
    data: Partial<SidequestWrite>,
    actorUserId: UserId
  ): Promise<SidequestSummary>
  findById(handle: DBHandle, sidequestId: SidequestId, includeUsers: boolean): Promise<SidequestSummary | null>
  getById(handle: DBHandle, sidequestId: SidequestId, includeUsers: boolean): Promise<SidequestSummary>
  findByIdWithRequest(
    handle: DBHandle,
    sidequestId: SidequestId,
    includeUsers: boolean
  ): Promise<SidequestSummaryWithRequest | null>
  getByIdWithRequest(
    handle: DBHandle,
    sidequestId: SidequestId,
    includeUsers: boolean
  ): Promise<SidequestSummaryWithRequest>
  findMany(
    handle: DBHandle,
    query: SidequestFilterQuery,
    page: Pageable,
    includeUsers: boolean
  ): Promise<SidequestSummary[]>
  findManyWithRequest(
    handle: DBHandle,
    query: SidequestFilterQuery,
    page: Pageable,
    includeUsers: boolean
  ): Promise<SidequestSummaryWithRequest[]>

  createRegistration(handle: DBHandle, sidequestId: SidequestId, userId: UserId): Promise<SidequestRegistration>
  deleteRegistration(handle: DBHandle, sidequestId: SidequestId, userId: UserId): Promise<void>
  findRegistrationById(
    handle: DBHandle,
    sidequestRegistrationId: SidequestRegistrationId
  ): Promise<SidequestRegistration | null>
  findRegistrations(handle: DBHandle, sidequestId: SidequestId): Promise<SidequestRegistration[]>

  createFileUpload(filename: string, contentType: string, createdByUserId: UserId): Promise<PresignedPost>

  createRequest(
    handle: DBHandle,
    interestGroupId: GroupId,
    requestedById: UserId,
    sidequest: RequestedSidequestWrite,
    sidequestRequest: SidequestRequestWrite
  ): Promise<SidequestSummaryWithRequest>
  reviewRequest(
    handle: DBHandle,
    sidequestRequestId: SidequestRequestId,
    reviewedById: UserId,
    review: SidequestRequestReviewWrite
  ): Promise<SidequestSummaryWithRequest>
  updateRequest(
    handle: DBHandle,
    sidequestId: SidequestId,
    actorUserId: UserId,
    sidequest: RequestedSidequestWrite,
    sidequestRequest: SidequestRequestWrite
  ): Promise<SidequestSummaryWithRequest>
}

export function getSidequestService(
  sidequestRepository: SidequestRepository,
  groupService: GroupService,
  s3Client: S3Client,
  s3BucketName: string,
  notificationService: NotificationService,
  configuration: Configuration
): SidequestService {
  return {
    async create(handle, data, actorUserId) {
      const interestGroup = await groupService.getBySlug(handle, data.interestGroupId)
      if (interestGroup.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
        throw new InvalidArgumentError(
          `Group(Slug=${data.interestGroupId},Name=${interestGroup.name}) is not an interest group`
        )
      }

      const capacity = data.capacity === 0 ? null : data.capacity
      const imageUrl = normalizeSidequestImageUrl(data.imageUrl)
      const [issue] = validateSidequest(data)
      if (issue !== undefined) {
        throw new InvalidArgumentError(issue.message)
      }

      const isBeingPublished = data.status === SidequestStatusSchema.enum.PUBLISHED
      const created = await sidequestRepository.create(handle, { ...data, capacity, imageUrl })

      if (isBeingPublished) {
        await sendPublishedNotification(handle, created, actorUserId)
      }

      return created
    },

    async update(handle, sidequestId, data, actorUserId) {
      const interestGroup =
        data.interestGroupId != null ? await groupService.getBySlug(handle, data.interestGroupId) : null
      if (interestGroup !== null && interestGroup.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
        throw new InvalidArgumentError(
          `Group(Slug=${data.interestGroupId},Name=${interestGroup.name}) is not an interest group`
        )
      }

      const previous = await this.getById(handle, sidequestId, false)
      const isBeingPublished =
        previous.status !== SidequestStatusSchema.enum.PUBLISHED && data.status === SidequestStatusSchema.enum.PUBLISHED

      const capacity = data.capacity === 0 ? null : data.capacity
      const imageUrl = data.imageUrl === undefined ? undefined : normalizeSidequestImageUrl(data.imageUrl)
      const [issue] = validateSidequest({
        start: data.start ?? previous.start,
        end: data.end ?? previous.end,
        registerEnd: data.registerEnd === undefined ? previous.registerEnd : data.registerEnd,
        deregisterDeadline:
          data.deregisterDeadline === undefined ? previous.deregisterDeadline : data.deregisterDeadline,
      })
      if (issue !== undefined) {
        throw new InvalidArgumentError(issue.message)
      }

      const updated = await sidequestRepository.update(handle, sidequestId, { ...data, capacity, imageUrl })

      if (isBeingPublished) {
        await sendPublishedNotification(handle, updated, actorUserId)
      }

      return updated
    },

    async findById(handle, sidequestId, includeUsers) {
      return sidequestRepository.findById(handle, sidequestId, includeUsers)
    },

    async getById(handle, sidequestId, includeUsers) {
      const sidequest = await this.findById(handle, sidequestId, includeUsers)
      if (sidequest === null) {
        throw new NotFoundError(`Sidequest(ID=${sidequestId}) not found`)
      }

      return sidequest
    },

    async findByIdWithRequest(handle, sidequestId, includeUsers) {
      return sidequestRepository.findByIdWithRequest(handle, sidequestId, includeUsers)
    },

    async getByIdWithRequest(handle, sidequestId, includeUsers) {
      const sidequest = await this.findByIdWithRequest(handle, sidequestId, includeUsers)
      if (sidequest === null) {
        throw new NotFoundError(`Sidequest(ID=${sidequestId}) not found`)
      }

      return sidequest
    },

    async findMany(handle, query, page, includeUsers) {
      return sidequestRepository.findMany(handle, query, page, includeUsers)
    },

    async findManyWithRequest(handle, query, page, includeUsers) {
      return sidequestRepository.findManyWithRequest(handle, query, page, includeUsers)
    },

    async createRegistration(handle, sidequestId, userId) {
      const sidequest = await this.getById(handle, sidequestId, false)
      if (sidequest.status !== SidequestStatusSchema.enum.PUBLISHED) {
        throw new FailedPreconditionError(`Cannot register for Sidequest(ID=${sidequestId}) that is not published`)
      }

      if (!isSidequestRegistrationOpen(sidequest)) {
        throw new FailedPreconditionError(
          `Cannot register for Sidequest(ID=${sidequestId}) after registration has closed`
        )
      }

      const existingRegistration = await sidequestRepository.findRegistrationByUserId(handle, sidequestId, userId)
      if (existingRegistration !== null) {
        return existingRegistration
      }

      return sidequestRepository.createRegistration(handle, sidequestId, userId)
    },

    async deleteRegistration(handle, sidequestId, userId) {
      const sidequest = await this.getById(handle, sidequestId, false)
      if (!isSidequestDeregistrationOpen(sidequest)) {
        throw new FailedPreconditionError(
          `Cannot deregister from Sidequest(ID=${sidequestId}) after deregistration has closed`
        )
      }

      const existingRegistration = await sidequestRepository.findRegistrationByUserId(handle, sidequestId, userId)
      if (existingRegistration === null) {
        return
      }

      return sidequestRepository.deleteRegistration(handle, sidequestId, userId)
    },

    async findRegistrationById(handle, sidequestRegistrationId) {
      return sidequestRepository.findRegistrationById(handle, sidequestRegistrationId)
    },

    async findRegistrations(handle, sidequestId) {
      return sidequestRepository.findRegistrations(handle, sidequestId)
    },

    async createFileUpload(filename, contentType, actorUserId) {
      const uuid = crypto.randomUUID()
      const key = `sidequest/${Date.now()}-${uuid}-${slugify(filename)}`

      return await createS3PresignedPost(s3Client, {
        bucket: s3BucketName,
        key,
        maxSizeKiB: SIDEQUEST_IMAGE_MAX_SIZE_KIB,
        contentType,
        createdByUserId: actorUserId,
      })
    },

    async createRequest(handle, interestGroupId, requestedById, sidequest, sidequestRequest) {
      const capacity = sidequest.capacity === 0 ? null : sidequest.capacity

      const createdSidequest = await this.create(
        handle,
        {
          ...sidequest,
          capacity,
          interestGroupId,
          status: SidequestStatusSchema.enum.IN_REVIEW,
        },
        requestedById
      )

      const createdRequest = await sidequestRepository.createRequest(
        handle,
        createdSidequest.id,
        requestedById,
        sidequestRequest
      )

      const groupDisplayName = getGroupDisplayName(createdSidequest.interestGroup)

      await notificationService.send(handle, {
        source: { type: "GLOBAL" },
        type: NotificationTypeSchema.enum.NEW_SIDEQUEST_REQUEST,
        title: `Ny søknad: ${createdSidequest.title}`,
        shortDescription: `${groupDisplayName} har søkt om å arrangere en Sidequest.`,
        link: {
          type: NotificationPayloadTypeSchema.enum.URL,
          url: `${configuration.WEB_PUBLIC_ORIGIN}/admin/sidequests/${createdSidequest.id}`,
        },
        recipientSelection: {
          rules: [{ type: "GROUP_MEMBERS", groupSlug: CommitteeGroupSlug.BACKLOG, includeFormerMembers: false }],
          excludedUserIds: [],
        },
        actorGroupId: interestGroupId,
        createdById: requestedById,
      })

      return createdRequest
    },

    async reviewRequest(handle, sidequestRequestId, reviewedById, review) {
      const sidequestRequest = await sidequestRepository.findRequestById(handle, sidequestRequestId)
      if (sidequestRequest === null) {
        throw new NotFoundError(`SidequestRequest(ID=${sidequestRequestId}) not found`)
      }

      const previous = await this.getById(handle, sidequestRequest.sidequestId, false)

      if (previous.status !== SidequestStatusSchema.enum.IN_REVIEW) {
        throw new FailedPreconditionError(
          `SidequestRequest(ID=${sidequestRequestId}) is no longer in review and cannot be reviewed`
        )
      }

      if (review.status === SidequestStatusSchema.enum.REJECTED) {
        const reviewNote = review.reviewNote?.trim() ?? ""
        if (reviewNote === "") {
          throw new InvalidArgumentError("A review note is required when rejecting a Sidequest request")
        }
      }

      await sidequestRepository.update(handle, sidequestRequest.sidequestId, {
        status: review.status,
      })

      const { status, ...requestUpdate } = review

      const updatedRequest = await sidequestRepository.updateRequest(handle, sidequestRequestId, {
        ...requestUpdate,
        approvedAmountNok: review.status === SidequestStatusSchema.enum.PUBLISHED ? review.approvedAmountNok : null,
        reviewedById,
        reviewedAt: getCurrentUTC(),
      })

      const isApproved = review.status === SidequestStatusSchema.enum.PUBLISHED
      const approvedAmountNok = review.status === SidequestStatusSchema.enum.PUBLISHED ? review.approvedAmountNok : null
      const hasApprovedFunding = approvedAmountNok !== null && approvedAmountNok > 0
      const reviewNote = updatedRequest.request?.reviewNote?.trim() ?? ""
      const hasReviewNote = reviewNote !== ""
      const reviewSummary = isApproved
        ? hasApprovedFunding
          ? `"${updatedRequest.title}" er publisert. Husk å sende kvittering innen 2 uker.`
          : `"${updatedRequest.title}" er publisert og synlig for medlemmer.`
        : `Søknaden om å arrangere "${updatedRequest.title}" er avslått.`

      await notificationService.send(handle, {
        source: { type: "GLOBAL" },
        type: NotificationTypeSchema.enum.SIDEQUEST_REQUEST_REVIEWED,
        title: isApproved
          ? `Søknaden din er godkjent: ${updatedRequest.title}`
          : `Søknaden din er avslått: ${updatedRequest.title}`,
        shortDescription: hasReviewNote ? `${reviewSummary} ${reviewNote}` : reviewSummary,
        content: buildReviewNotificationContent({
          isApproved,
          title: updatedRequest.title,
          approvedAmountNok,
          reviewNote,
        }),
        link: {
          type: NotificationPayloadTypeSchema.enum.URL,
          url: `${configuration.WEB_PUBLIC_ORIGIN}${getInterestGroupAdminUrl(updatedRequest.interestGroup.slug)}/soknader/${updatedRequest.id}`,
        },
        recipientSelection: {
          rules: [{ type: "USERS", userIds: [sidequestRequest.requestedById] }],
          excludedUserIds: [],
        },
        actorGroupId: CommitteeGroupSlug.BACKLOG,
        createdById: reviewedById,
      })

      if (isApproved) {
        await sendPublishedNotification(handle, updatedRequest, reviewedById, [sidequestRequest.requestedById])
      }

      return updatedRequest
    },

    async updateRequest(handle, sidequestId, actorUserId, sidequest, sidequestRequest) {
      const previous = await this.getByIdWithRequest(handle, sidequestId, false)
      if (previous.request === null) {
        throw new NotFoundError(`SidequestRequest for Sidequest(ID=${sidequestId}) not found`)
      }

      if (previous.status !== SidequestStatusSchema.enum.IN_REVIEW) {
        throw new FailedPreconditionError(
          `Sidequest(ID=${sidequestId}) can only be edited while the request is in review`
        )
      }

      await this.update(
        handle,
        sidequestId,
        {
          ...sidequest,
          interestGroupId: previous.interestGroupId,
          status: previous.status,
        },
        actorUserId
      )

      return sidequestRepository.updateRequest(handle, previous.request.id, sidequestRequest)
    },
  }

  function escapeHtml(value: string) {
    return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
  }

  function buildReviewNotificationContent({
    isApproved,
    title,
    approvedAmountNok,
    reviewNote,
  }: {
    isApproved: boolean
    title: string
    approvedAmountNok: number | null
    reviewNote: string
  }) {
    const hasApprovedFunding = approvedAmountNok !== null && approvedAmountNok > 0
    const hasReviewNote = reviewNote !== ""

    if (!hasApprovedFunding && !hasReviewNote) {
      return undefined
    }

    const parts: string[] = []

    if (isApproved) {
      if (hasApprovedFunding) {
        parts.push(
          `<p>"${escapeHtml(title)}" er publisert og synlig for medlemmer. Dere er innvilget ${approvedAmountNok} kr i støtte.</p>`,
          '<p>Man må selv legge ut, og i etterkant sende inn kvittering på <a href="https://autobank.online.ntnu.no/">Autobank.online.ntnu.no</a> med informasjon om hvor mange som møtte opp. Kvitteringen må sendes innen 2 uker etter arrangementet. I feltet «Ansvarlig enhet» setter du Backlog, og ellers bare beskriv hva utlegget har gått til.</p>'
        )
      } else {
        parts.push(`<p>"${escapeHtml(title)}" er publisert og synlig for medlemmer.</p>`)
      }
    } else {
      parts.push(`<p>Søknaden om å arrangere "${escapeHtml(title)}" er avslått.</p>`)
    }

    if (hasReviewNote) {
      parts.push(`<p>Notat fra Backlog:</p><p>${escapeHtml(reviewNote).replaceAll("\n", "<br>")}</p>`)
    }

    return parts.join("")
  }

  async function sendPublishedNotification(
    handle: DBHandle,
    sidequest: SidequestSummary,
    createdById: UserId,
    excludedUserIds: UserId[] = []
  ) {
    const displayName = getGroupDisplayName(sidequest.interestGroup)

    await notificationService.send(handle, {
      type: NotificationTypeSchema.enum.NEW_SIDEQUEST,
      title: `Ny Sidequest: ${sidequest.title}`,
      shortDescription: `${displayName} har publisert en ny Sidequest.`,
      source: { type: "SIDEQUEST", sidequestId: sidequest.id },
      recipientSelection: {
        rules: [{ type: "GROUP_MEMBERS", groupSlug: sidequest.interestGroupId, includeFormerMembers: false }],
        excludedUserIds,
      },
      actorGroupId: sidequest.interestGroupId,
      createdById,
    })
  }
}
