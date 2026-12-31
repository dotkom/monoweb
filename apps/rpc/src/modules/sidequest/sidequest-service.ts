import type { S3Client } from "@aws-sdk/client-s3"
import type { PresignedPost } from "@aws-sdk/s3-presigned-post"
import type { DBHandle } from "@dotkomonline/db"
import type { Pageable } from "@dotkomonline/utils"
import { createS3PresignedPost, getCurrentUTC, slugify, formatEmailSubject } from "@dotkomonline/utils"
import type { Configuration } from "../../configuration"
import { FailedPreconditionError, InvalidArgumentError, NotFoundError } from "../../error"
import { CommitteeGroupSlug } from "../authorization-service"
import { getGroupDisplayName, GroupTypeSchema, type GroupId } from "../group/group"
import type { GroupService } from "../group/group-service"
import { SIDEQUEST_NOTIFICATIONS } from "../notification/definitions/sidequest"
import { scheduleNotificationEmail } from "../notification/notification-tasks"
import { emails } from "../email/email-template"
import type { TaskSchedulingService } from "../task/task-scheduling-service"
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
  SIDEQUEST_IMAGE_MAX_SIZE_KIB,
  SidequestStatusSchema,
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
}

export function getSidequestService(
  sidequestRepository: SidequestRepository,
  groupService: GroupService,
  s3Client: S3Client,
  s3BucketName: string,
  notificationService: NotificationService,
  taskSchedulingService: TaskSchedulingService,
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

      const isBeingPublished = data.status === SidequestStatusSchema.enum.PUBLISHED
      const created = await sidequestRepository.create(handle, { ...data, capacity })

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

      const updated = await sidequestRepository.update(handle, sidequestId, { ...data, capacity })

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
      if (!isSidequestRegistrationOpen(sidequest)) {
        throw new FailedPreconditionError(
          `Cannot register for Sidequest(ID=${sidequestId}) after registration has closed`
        )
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

      const backlog = await groupService.getBySlug(handle, CommitteeGroupSlug.BACKLOG)
      const groupDisplayName = getGroupDisplayName(createdSidequest.interestGroup)
      const title = `Ny søknad: ${createdSidequest.title}`

      if (backlog.email !== null && backlog.email !== "") {
        await scheduleNotificationEmail(
          handle,
          taskSchedulingService,
          {
            subject: formatEmailSubject(title),
            definition: emails.NOTIFICATION,
            data: {
              title,
              message: `${groupDisplayName} har søkt om å arrangere en Sidequest.`,
              senderName: groupDisplayName,
              notificationUrl: `${configuration.WEB_PUBLIC_ORIGIN}/admin/sidequests/${createdSidequest.id}`,
              linkUrl: null,
            },
          },
          [{ email: backlog.email }]
        )
      }

      return createdRequest
    },

    async reviewRequest(handle, sidequestRequestId, reviewedById, review) {
      const sidequestRequest = await sidequestRepository.findRequestById(handle, sidequestRequestId)
      if (sidequestRequest === null) {
        throw new NotFoundError(`SidequestRequest(ID=${sidequestRequestId}) not found`)
      }

      const previous = await this.getById(handle, sidequestRequest.sidequestId, false)

      await sidequestRepository.update(handle, sidequestRequest.sidequestId, {
        status: review.status,
      })

      const { status, ...requestUpdate } = review
      const isApproved = status === SidequestStatusSchema.enum.PUBLISHED
      const approvedAmountNok = isApproved ? review.approvedAmountNok : null

      const updatedRequest = await sidequestRepository.updateRequest(handle, sidequestRequestId, {
        ...requestUpdate,
        approvedAmountNok,
        reviewedById,
        reviewedAt: getCurrentUTC(),
      })

      const hasApprovedFunding = approvedAmountNok !== null && approvedAmountNok > 0

      await notificationService.send(handle, {
        definition: SIDEQUEST_NOTIFICATIONS.SIDEQUEST_REQUEST_REVIEWED,
        data: {
          sidequest: updatedRequest,
          isApproved,
          fundingAmountNok: hasApprovedFunding ? approvedAmountNok : null,
        },
        recipientUserIds: [sidequestRequest.requestedById],
        actorGroupId: CommitteeGroupSlug.BACKLOG,
        createdById: reviewedById,
      })

      if (isApproved && previous.status !== SidequestStatusSchema.enum.PUBLISHED) {
        await sendPublishedNotification(handle, updatedRequest, reviewedById, [sidequestRequest.requestedById])
      }

      return updatedRequest
    },
  }

  async function sendPublishedNotification(
    handle: DBHandle,
    sidequest: SidequestSummary,
    createdById: UserId,
    excludedUserIds: UserId[] = []
  ) {
    await notificationService.send(handle, {
      definition: SIDEQUEST_NOTIFICATIONS.NEW_SIDEQUEST,
      data: sidequest,
      recipientSelection: {
        rules: [{ type: "GROUP_MEMBERS", groupSlug: sidequest.interestGroupId, includeFormerMembers: false }],
        excludedUserIds,
      },
      actorGroupId: sidequest.interestGroupId,
      createdById,
    })
  }
}
