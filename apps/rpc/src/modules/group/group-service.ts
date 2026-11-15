import type { S3Client } from "@aws-sdk/client-s3"
import type { PresignedPost } from "@aws-sdk/s3-presigned-post"
import type { DBHandle } from "@dotkomonline/db"
import {
  createAbsoluteUserProfileUrl,
  createS3PresignedPost,
  formatEmailSubject,
  getCurrentUTC,
  slugify,
} from "@dotkomonline/utils"
import { areIntervalsOverlapping, compareAsc, compareDesc, isAfter, isEqual } from "date-fns"
import { maxTime } from "date-fns/constants"
import crypto from "node:crypto"
import invariant from "tiny-invariant"
import { FailedPreconditionError, IllegalStateError, InvalidArgumentError, NotFoundError } from "../../error"
import type { UserId } from "../user/user"
import type { ContactMessage } from "../email/email"
import type { EmailService } from "../email/email-service"
import { emails } from "../email/email-template"
import type { UserService } from "../user/user-service"
import {
  type Group,
  type GroupByMemberFilter,
  type GroupId,
  type GroupMember,
  type GroupMembership,
  type GroupMembershipId,
  type GroupMembershipWrite,
  type GroupMembershipWriteWithRoles,
  type GroupRole,
  type GroupRoleId,
  type GroupRoleWrite,
  type GroupType,
  type GroupWrite,
  type InterestGroupComment,
  type InterestGroupCommentId,
  type InterestGroupCommentThread,
  type InterestGroupCommentWrite,
  DEFAULT_GROUP_ROLE_TEMPLATE,
  GROUP_IMAGE_MAX_SIZE_KIB,
  GroupRoleTypeEnum,
  GroupTypeSchema,
  areGroupRolesEqual,
  canContactGroup,
  canEndInterestGroupMembership,
  createGroupPageUrl,
  findActiveGroupMembershipIn,
  getDefaultGroupMemberRoles,
  getGroupDisplayName,
  isGroupMembershipActive,
} from "./group"
import type { GroupRepository } from "./group-repository"

export interface GroupService {
  create(handle: DBHandle, data: GroupWrite): Promise<Group>
  update(handle: DBHandle, groupSlug: GroupId, data: Partial<GroupWrite>): Promise<Group>
  delete(handle: DBHandle, groupSlug: GroupId): Promise<Group>
  findBySlug(handle: DBHandle, groupSlug: GroupId): Promise<Group | null>
  /**
   * Get a group by its id
   *
   * @throws {NotFoundError} if the group does not exist
   */
  getBySlug(handle: DBHandle, groupSlug: GroupId): Promise<Group>
  getByGroupRoleId(handle: DBHandle, groupRoleId: GroupRoleId): Promise<Group>
  getByGroupMembershipId(handle: DBHandle, groupMembershipId: GroupMembershipId): Promise<Group>
  /**
   * Get a group by its slug and type
   *
   * @throws {NotFoundError} if the group does not exist
   */
  getBySlugAndType(handle: DBHandle, groupSlug: GroupId, groupType: GroupType): Promise<Group>
  findMany(handle: DBHandle, filter?: { includeEmailGroups?: boolean }): Promise<Group[]>
  findManyByType(handle: DBHandle, groupType: GroupType): Promise<Group[]>
  findManyByGroupSlugs(handle: DBHandle, groupSlugs: GroupId[]): Promise<Group[]>
  findManyByMemberUserId(handle: DBHandle, userId: UserId, filter?: GroupByMemberFilter): Promise<Group[]>

  getMember(handle: DBHandle, groupSlug: GroupId, userId: UserId): Promise<GroupMember>
  findMembersBySlug(handle: DBHandle, groupSlug: GroupId): Promise<Map<UserId, GroupMember>>
  findLeadersBySlug(handle: DBHandle, groupSlug: GroupId): Promise<Map<UserId, GroupMember>>

  getMembershipById(handle: DBHandle, groupMembershipId: GroupMembershipId): Promise<GroupMembership>
  allMembershipsByUserId(handle: DBHandle, userId: UserId): Promise<GroupMembership[]>
  startMembership(
    handle: DBHandle,
    userId: UserId,
    groupSlug: GroupId,
    groupRoleIds?: Set<GroupRoleId>
  ): Promise<GroupMembership>
  endMembership(handle: DBHandle, userId: UserId, groupSlug: GroupId): Promise<GroupMembership | null>
  /**
   * End an interest group membership that has no non-default roles,
   * to prevent an interest group from becoming leaderless
   *
   * @throws {InvalidArgumentError} if the group is not an interest group
   * @throws {FailedPreconditionError} if an active membership has a non-default role
   */
  endInterestGroupMembership(handle: DBHandle, userId: UserId, groupSlug: GroupId): Promise<GroupMembership | null>
  /**
   * Attempts to update a membership if it doesn't overlap with existing memberships
   *
   * @throws {NotFoundError} if the group membership does not exist
   * @throws {FailedPreconditionError} if the membership overlaps others
   */
  updateMembership(
    handle: DBHandle,
    groupMembershipId: GroupMembershipId,
    groupMembershipData: GroupMembershipWrite,
    groupRoleIds: Set<GroupRoleId>
  ): Promise<GroupMembership>
  deleteManyGroupMemberships(handle: DBHandle, groupMembershipIds: GroupMembershipId[]): Promise<void>
  /**
   * Reduces the array of memberships to its simplest form, removing overlapping memberships and merging memberships
   * which could be merged.
   */
  simplifyMemberships(memberships: GroupMembership[]): GroupMembershipWriteWithRoles[]

  createRole(handle: DBHandle, groupRoleData: GroupRoleWrite): Promise<GroupRole>
  updateRole(handle: DBHandle, groupRoleId: GroupRoleId, groupRoleData: GroupRoleWrite): Promise<GroupRole>
  deleteRole(handle: DBHandle, groupRoleId: GroupRoleId): Promise<void>
  getOrCreateDefaultGroupRole(handle: DBHandle, groupSlug: GroupId): Promise<GroupRole>

  createInterestGroupComment(
    handle: DBHandle,
    interestGroupId: GroupId,
    data: InterestGroupCommentWrite,
    authorId: UserId
  ): Promise<InterestGroupComment>
  findManyInterestGroupComments(handle: DBHandle, interestGroupId: GroupId): Promise<InterestGroupCommentThread[]>
  findInterestGroupCommentById(
    handle: DBHandle,
    commentId: InterestGroupCommentId
  ): Promise<InterestGroupComment | null>

  sendContactMessage(handle: DBHandle, groupSlug: GroupId, userId: UserId, message: ContactMessage): Promise<void>

  createFileUpload(filename: string, contentType: string, createdByUserId: UserId): Promise<PresignedPost>
}

export function getGroupService(
  groupRepository: GroupRepository,
  userService: UserService,
  emailService: EmailService,
  s3Client: S3Client,
  s3BucketName: string,
  webOrigin: string
): GroupService {
  return {
    async create(handle, data) {
      let slug = slugify(data.abbreviation)
      const inputSlug = data.slug?.trim()
      if (inputSlug && inputSlug.length > 1) {
        slug = slugify(inputSlug)
      }

      // We try to find an available slug. This should hopefully never run more than once, but maybe some future idiot
      // is trying to break the authorization system by creating a group with a name that is already taken.
      for (let i = 1; ; i++) {
        const match = await groupRepository.findBySlug(handle, slug)
        if (match === null) {
          break
        }
        // If the id already exists, we try something like slug-1
        slug = `${slugify(data.abbreviation)}-${i}`
      }

      await groupRepository.create(handle, slug, data)
      await groupRepository.createGroupRoles(handle, getDefaultGroupMemberRoles(slug))

      return await this.getBySlug(handle, slug)
    },

    async update(handle, groupSlug, data) {
      const inputSlug = data.slug?.trim()
      const slug = inputSlug && inputSlug.length > 1 ? slugify(inputSlug) : undefined

      return groupRepository.update(handle, groupSlug, { ...data, slug })
    },

    async delete(handle, groupSlug) {
      return await groupRepository.delete(handle, groupSlug)
    },

    async findBySlug(handle, groupSlug) {
      return groupRepository.findBySlug(handle, groupSlug)
    },

    async getBySlug(handle, groupSlug) {
      const group = await this.findBySlug(handle, groupSlug)
      if (!group) {
        throw new NotFoundError(`Group(Slug=${groupSlug}) not found`)
      }
      return group
    },

    async getByGroupRoleId(handle, groupRoleId) {
      const group = await groupRepository.findByGroupRoleId(handle, groupRoleId)
      if (!group) {
        throw new NotFoundError(`Group with GroupRole(ID=${groupRoleId}) not found`)
      }
      return group
    },

    async getByGroupMembershipId(handle, groupMembershipId) {
      const group = await groupRepository.findByGroupMembershipId(handle, groupMembershipId)
      if (!group) {
        throw new NotFoundError(`Group with GroupMembership(ID=${groupMembershipId}) not found`)
      }
      return group
    },

    async getBySlugAndType(handle, groupSlug, groupType) {
      const group = await groupRepository.findBySlug(handle, groupSlug)
      if (!group || group.type !== groupType) {
        throw new NotFoundError(`Group(Slug=${groupSlug}, Type=${groupType}) not found`)
      }
      return group
    },

    async findLeadersBySlug(handle, groupSlug) {
      const leaders = await groupRepository.findGroupMembersByRoleType(handle, groupSlug, GroupRoleTypeEnum.LEADER)

      return leaders.reduce((map, leader) => {
        map.set(leader.id, leader)
        return map
      }, new Map<UserId, GroupMember>())
    },

    async findMany(handle, filter) {
      return groupRepository.findMany(handle, filter)
    },

    async findManyByType(handle, groupType) {
      return groupRepository.findManyByType(handle, groupType)
    },

    async findManyByGroupSlugs(handle, groupSlugs) {
      const groups = await groupRepository.findManyBySlugs(handle, groupSlugs)

      if (groups.length < groupSlugs.length) {
        const missingGroupSlugs = groupSlugs.filter(
          (groupSlug) => groups.find((group) => group.slug === groupSlug) === null
        )
        throw new NotFoundError(`Group(Slug in [${missingGroupSlugs.join(", ")}]) not found`)
      }

      return groups
    },

    async findManyByMemberUserId(handle, userId, filter) {
      return groupRepository.findManyByUserId(handle, userId, filter)
    },

    async getMember(handle, groupSlug, userId) {
      const memberships = await groupRepository.findManyGroupMemberships(handle, groupSlug, userId)

      if (memberships.length === 0) {
        throw new Error(`Member not found for user ${userId} in group ${groupSlug}`)
      }

      const user = await userService.getById(handle, userId)
      const groupMemberships = memberships.sort((a, b) => compareDesc(a.start, b.start))

      return {
        ...user,
        groupMemberships,
      }
    },

    async findMembersBySlug(handle, groupSlug) {
      const memberships = await groupRepository.findManyGroupMemberships(handle, groupSlug, null)

      if (memberships.length === 0) {
        return new Map()
      }

      const members = new Map<UserId, GroupMember>()

      // TODO: N+1 Query
      const usersPromises = memberships.map((member) => userService.getById(handle, member.userId))
      const users = await Promise.all(usersPromises)

      for (const user of users) {
        const groupMemberships = memberships
          .filter((membership) => membership.userId === user.id)
          .sort((a, b) => compareDesc(a.start, b.start))

        if (groupMemberships.length === 0) {
          throw new IllegalStateError(`No group memberships found for User(ID=${user.id}) in Group(Slug=${groupSlug})`)
        }

        members.set(user.id, {
          ...user,
          groupMemberships,
        })
      }

      return members
    },

    async getMembershipById(handle, groupMembershipId) {
      const membership = await groupRepository.findGroupMembershipById(handle, groupMembershipId)
      if (membership === null) {
        throw new NotFoundError(`GroupMembership(ID=${groupMembershipId}) not found`)
      }

      return membership
    },

    async allMembershipsByUserId(handle, userId) {
      return groupRepository.findManyGroupMemberships(handle, null, userId)
    },

    async startMembership(handle, userId, groupSlug, groupRoleIds) {
      await this.endMembership(handle, userId, groupSlug)

      const data: GroupMembershipWrite = {
        userId,
        groupId: groupSlug,
        start: getCurrentUTC(),
        end: null,
      }

      let resolvedGroupRoleIds = groupRoleIds
      if (resolvedGroupRoleIds === undefined || resolvedGroupRoleIds.size === 0) {
        const defaultRole = await this.getOrCreateDefaultGroupRole(handle, groupSlug)
        resolvedGroupRoleIds = new Set([defaultRole.id])
      }

      return groupRepository.createGroupMembership(handle, data, resolvedGroupRoleIds)
    },

    async endMembership(handle, userId, groupSlug) {
      const membership = await groupRepository.findActiveGroupMembership(handle, groupSlug, userId)

      if (membership === null) {
        return null
      }

      const groupRoleIds = new Set(membership.roles.map((role) => role.id))
      const membershipData: GroupMembershipWrite = {
        userId: membership.userId,
        groupId: membership.groupId,
        start: membership.start,
        end: getCurrentUTC(),
      }

      return groupRepository.updateGroupMembership(handle, membership.id, membershipData, groupRoleIds)
    },

    async endInterestGroupMembership(handle, userId, groupSlug) {
      const group = await this.getBySlug(handle, groupSlug)
      if (group.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
        throw new InvalidArgumentError(`Group(Slug=${groupSlug}) is not an interest group`)
      }

      const memberships = await this.allMembershipsByUserId(handle, userId)
      const activeMembership = findActiveGroupMembershipIn(memberships, groupSlug)
      if (activeMembership !== null && !canEndInterestGroupMembership(activeMembership)) {
        const user = await userService.getById(handle, userId)
        throw new FailedPreconditionError(
          `User(ID=${user.id},Name=${user.name}) cannot end GroupMembership in Group(Slug=${groupSlug}) because they have a non-default GroupRole`
        )
      }

      return this.endMembership(handle, userId, groupSlug)
    },

    async updateMembership(handle, groupMembershipId, groupMembershipData, groupRoleIds) {
      const currentMembership = await groupRepository.findGroupMembershipById(handle, groupMembershipId)
      if (!currentMembership) {
        throw new NotFoundError(`GroupMembership(ID=${groupMembershipId}) not found`)
      }

      const memberships = await groupRepository.findManyGroupMemberships(
        handle,
        currentMembership.groupId,
        currentMembership.userId
      )

      for (const membership of memberships) {
        if (membership.id === groupMembershipId) continue

        const maxDate = new Date(maxTime)

        if (
          areIntervalsOverlapping(
            { start: membership.start, end: membership.end ?? maxDate },
            { start: groupMembershipData.start, end: groupMembershipData.end ?? maxDate },
            { inclusive: false }
          )
        ) {
          throw new FailedPreconditionError(
            `GroupMembership(ID=${groupMembershipId}) overlaps with existing memberships`
          )
        }
      }

      const group = await this.getByGroupMembershipId(handle, groupMembershipId)
      let resolvedGroupRoleIds = groupRoleIds
      if (resolvedGroupRoleIds.size === 0) {
        const defaultRole = await this.getOrCreateDefaultGroupRole(handle, group.slug)
        resolvedGroupRoleIds = new Set([defaultRole.id])
      }

      return await groupRepository.updateGroupMembership(
        handle,
        groupMembershipId,
        groupMembershipData,
        resolvedGroupRoleIds
      )
    },

    async createRole(handle, groupRoleData) {
      const group = await this.getBySlug(handle, groupRoleData.groupId)
      const currentDefaultRole = group.roles.find((role) => role.isDefault === true)
      if (currentDefaultRole !== undefined && groupRoleData.isDefault === true) {
        await groupRepository.updateGroupRole(handle, currentDefaultRole.id, {
          isDefault: false,
        })
      }

      const result = await groupRepository.createGroupRoles(handle, [groupRoleData])
      const role = result.at(0)
      invariant(role !== undefined, "Role should exist after creation")

      return role
    },

    async updateRole(handle, groupRoleId, groupRoleData) {
      const group = await this.getByGroupRoleId(handle, groupRoleId)
      const role = group.roles.find((role) => role.id === groupRoleId)
      const currentDefaultRole = group.roles.find((role) => role.isDefault === true)

      if (role === undefined) {
        throw new NotFoundError(`GroupRole(ID=${groupRoleId}) not found`)
      }

      const wasPreviouslyDefault = role.isDefault === true
      const isNowDefault = groupRoleData.isDefault === true

      if (wasPreviouslyDefault && !isNowDefault) {
        throw new FailedPreconditionError(
          `Cannot set GroupRole(ID=${groupRoleId}) as non-default because it is the default role for Group(Slug=${group.slug})`
        )
      }

      if (
        !wasPreviouslyDefault &&
        isNowDefault &&
        currentDefaultRole !== undefined &&
        currentDefaultRole.id !== groupRoleId
      ) {
        await groupRepository.updateGroupRole(handle, currentDefaultRole.id, {
          isDefault: false,
        })
      }

      return await groupRepository.updateGroupRole(handle, groupRoleId, groupRoleData)
    },

    async deleteRole(handle, groupRoleId) {
      const group = await this.getByGroupRoleId(handle, groupRoleId)
      const role = group.roles.find((role) => role.id === groupRoleId)
      if (role?.isDefault === true) {
        throw new FailedPreconditionError(
          `Cannot delete GroupRole(ID=${groupRoleId}) because it is the default role for Group(Slug=${group.slug})`
        )
      }

      return await groupRepository.deleteGroupRole(handle, groupRoleId)
    },

    simplifyMemberships(memberships) {
      const membershipsByGroup = new Map<string, GroupMembership[]>()

      for (const membership of memberships) {
        const groupMemberships = membershipsByGroup.getOrInsert(membership.groupId, [])
        groupMemberships.push(membership)
      }

      const results: GroupMembershipWriteWithRoles[] = []

      for (const groupMemberships of membershipsByGroup.values()) {
        const simplified = simplifyGroupMemberships(groupMemberships)
        results.push(...simplified)
      }

      return results
    },

    async deleteManyGroupMemberships(handle: DBHandle, groupMembershipIds: GroupMembershipId[]): Promise<void> {
      return groupRepository.deleteGroupMemberships(handle, groupMembershipIds)
    },

    async getOrCreateDefaultGroupRole(handle: DBHandle, groupSlug: GroupId): Promise<GroupRole> {
      const group = await this.getBySlug(handle, groupSlug)
      const existingDefault = group.roles.find((role) => role.isDefault === true)

      if (existingDefault !== undefined && existingDefault.type === DEFAULT_GROUP_ROLE_TEMPLATE.type) {
        return existingDefault
      }

      // Prefer an exact template match, then any COSMETIC role, then a role that only
      // shares the template name (which we normalize to COSMETIC so it is safe as default)
      const exactMatch = group.roles.find(
        (role) => role.type === DEFAULT_GROUP_ROLE_TEMPLATE.type && role.name === DEFAULT_GROUP_ROLE_TEMPLATE.name
      )
      const cosmeticMatch = group.roles.find((role) => role.type === DEFAULT_GROUP_ROLE_TEMPLATE.type)
      const nameMatch = group.roles.find((role) => role.name === DEFAULT_GROUP_ROLE_TEMPLATE.name)
      const candidate = exactMatch ?? cosmeticMatch ?? nameMatch

      if (candidate !== undefined) {
        if (existingDefault !== undefined && existingDefault.id !== candidate.id) {
          await groupRepository.updateGroupRole(handle, existingDefault.id, {
            isDefault: false,
          })
        }

        return await groupRepository.updateGroupRole(handle, candidate.id, {
          isDefault: true,
          type: DEFAULT_GROUP_ROLE_TEMPLATE.type,
        })
      }

      if (existingDefault !== undefined) {
        await groupRepository.updateGroupRole(handle, existingDefault.id, {
          isDefault: false,
        })
      }

      return await this.createRole(handle, {
        ...DEFAULT_GROUP_ROLE_TEMPLATE,
        groupId: groupSlug,
        isDefault: true,
      })
    },

    async createInterestGroupComment(handle, interestGroupId, data, authorId) {
      const group = await this.getBySlug(handle, interestGroupId)
      if (group.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
        throw new InvalidArgumentError(`Group(Slug=${interestGroupId}) is not an interest group`)
      }

      if (data.parentId != null) {
        const parentComment = await this.findInterestGroupCommentById(handle, data.parentId)
        if (parentComment === null) {
          throw new NotFoundError(`InterestGroupComment(ID=${data.parentId}) not found`)
        }

        if (parentComment.interestGroupId !== interestGroupId) {
          throw new InvalidArgumentError(
            `InterestGroupComment(ID=${parentComment.id}) does not belong to Group(Slug=${interestGroupId})`
          )
        }

        if (parentComment.parentId !== null) {
          throw new FailedPreconditionError(
            `InterestGroupComment cannot be created with parent InterestGroupComment(ID=${parentComment.id}), as it already has a parent.`
          )
        }
      }

      return groupRepository.createInterestGroupComment(handle, interestGroupId, data, authorId)
    },

    async findManyInterestGroupComments(handle, interestGroupId) {
      const group = await this.getBySlug(handle, interestGroupId)
      if (group.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
        throw new InvalidArgumentError(`Group(Slug=${interestGroupId}) is not an interest group`)
      }

      const comments = await groupRepository.findManyInterestGroupComments(handle, interestGroupId)
      return buildInterestGroupCommentThreads(comments)
    },

    async findInterestGroupCommentById(handle, commentId) {
      return groupRepository.findInterestGroupCommentById(handle, commentId)
    },

    async sendContactMessage(handle, groupSlug, userId, message) {
      const user = await userService.getById(handle, userId)

      if (user.email === null) {
        throw new InvalidArgumentError(`User(ID=${user.id}) does not have an email address`)
      }

      const group = await this.getBySlug(handle, groupSlug)

      if (!canContactGroup(group)) {
        throw new InvalidArgumentError(`Group(Slug=${groupSlug}) cannot be contacted`)
      }

      const recipients = [...new Set([user.email, group.email])]
      const groupName = getGroupDisplayName(group)

      await emailService.send({
        to: recipients,
        replyTo: recipients,
        subject: formatEmailSubject(`Meldingen din til ${groupName} er sendt!`),
        definition: emails.CONTACT_MESSAGE,
        data: {
          targetName: groupName,
          targetUrl: new URL(createGroupPageUrl(group), webOrigin).toString(),
          event: null,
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
      const key = `group/${Date.now()}-${uuid}-${slugify(filename)}`

      return await createS3PresignedPost(s3Client, {
        bucket: s3BucketName,
        key,
        maxSizeKiB: GROUP_IMAGE_MAX_SIZE_KIB,
        contentType,
        createdByUserId,
      })
    },
  }
}

function buildInterestGroupCommentThreads(comments: InterestGroupComment[]): InterestGroupCommentThread[] {
  const threads = comments
    .filter((comment) => comment.parentId === null)
    .map((comment) => ({
      comment,
      replies: comments
        .filter((reply) => reply.parentId === comment.id)
        .toSorted((left, right) => compareAsc(left.createdAt, right.createdAt)),
    }))

  return threads.toSorted((left, right) =>
    compareDesc(getInterestGroupCommentThreadLastActivity(left), getInterestGroupCommentThreadLastActivity(right))
  )
}

function getInterestGroupCommentThreadLastActivity(thread: InterestGroupCommentThread): Date {
  return thread.replies.at(-1)?.createdAt ?? thread.comment.createdAt
}

type Segment = {
  start: Date
  end: Date | null
  roles: GroupRole[]
  sourceMembership: GroupMembership
}

/**
 * Simplifies a list of group memberships by merging overlapping memberships and removing duplicate memberships.
 *
 * @example
 * // Example with boundaries 0-5 and roles A, B, and C:
 * 0   1     2  3  4  5
 * A---------   C-----
 *     B-----------
 *
 * // Result:
 * 0   1     2  3  4  5
 * A---      B--   C--
 *     AB----   BC-
 */
export function simplifyGroupMemberships(memberships: GroupMembership[]): GroupMembershipWriteWithRoles[] {
  const hasOngoingMembership = memberships.some(isGroupMembershipActive)

  // This set collects membership boundary points so we can recreate segments for merging roles into.
  const boundaryTimestamps = new Set<number>()

  for (const membership of memberships) {
    boundaryTimestamps.add(membership.start.getTime())

    if (membership.end !== null) {
      boundaryTimestamps.add(membership.end.getTime())
    }
  }

  const sortedBoundaries = [...boundaryTimestamps].toSorted((a, b) => a - b).map((timestamp) => new Date(timestamp))

  const segments: Segment[] = []

  for (let i = 0; i < sortedBoundaries.length; i++) {
    const segmentStart = sortedBoundaries[i]
    const isLastBoundary = i === sortedBoundaries.length - 1

    if (isLastBoundary && !hasOngoingMembership) {
      break
    }

    const segmentEnd = isLastBoundary ? null : sortedBoundaries[i + 1]

    const activeRolesInSegment: GroupRole[] = []
    let sourceMembership: GroupMembership | null = null

    for (const membership of memberships) {
      const isSegmentStartContained = !isAfter(membership.start, segmentStart)
      const isSegmentEndContained = membership.end === null || isAfter(membership.end, segmentStart)

      if (isSegmentStartContained && isSegmentEndContained) {
        activeRolesInSegment.push(...membership.roles)

        if (sourceMembership === null) {
          sourceMembership = membership
        }
      }
    }

    if (activeRolesInSegment.length === 0 || sourceMembership === null) {
      continue
    }

    const uniqueRolesById = new Map<string, GroupRole>()
    for (const role of activeRolesInSegment) {
      if (!uniqueRolesById.has(role.id)) {
        uniqueRolesById.set(role.id, role)
      }
    }

    segments.push({
      start: segmentStart,
      end: segmentEnd,
      roles: [...uniqueRolesById.values()],
      sourceMembership,
    })
  }

  const mergedSegments: Segment[] = []

  for (const segment of segments) {
    const previousSegment = mergedSegments.length > 0 ? mergedSegments[mergedSegments.length - 1] : null

    const canMergeWithPrevious =
      previousSegment !== null &&
      previousSegment.end !== null &&
      isEqual(previousSegment.end, segment.start) &&
      areGroupRolesEqual(previousSegment.roles, segment.roles)

    if (canMergeWithPrevious && previousSegment !== null) {
      previousSegment.end = segment.end
    } else {
      mergedSegments.push({ ...segment })
    }
  }

  return mergedSegments.map((segment) => ({
    start: segment.start,
    end: segment.end,
    userId: segment.sourceMembership.userId,
    groupId: segment.sourceMembership.groupId,
    roleIds: new Set(segment.roles.map((role) => role.id)),
  }))
}
