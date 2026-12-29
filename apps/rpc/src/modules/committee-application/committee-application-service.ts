import { type DBHandle, Prisma } from "@dotkomonline/db"
import { getLogger } from "@dotkomonline/logger"
import { formatEmailSubject, getCurrentUTC, type Pageable } from "@dotkomonline/utils"
import { addMinutes, compareAsc, differenceInMinutes, isAfter, isBefore, isEqual } from "date-fns"
import { randomUUID } from "node:crypto"
import {
  AlreadyExistsError,
  FailedPreconditionError,
  ForbiddenError,
  IllegalStateError,
  InvalidArgumentError,
  NotFoundError,
} from "../../error"
import { parseOrReport } from "../../invariant"
import { canManageCommitteeApplicationPeriod } from "../../permissions/committee-application-permissions"
import type { EmailService } from "../email/email-service"
import { emails } from "../email/email-template"
import { createGroupPageUrl, getGroupDisplayName, type GroupId } from "../group/group"
import type { GroupRepository } from "../group/group-repository"
import { hasValidMazemapRoom } from "../mazemap/mazemap"
import type { UserId } from "../user/user"
import type { UserRepository } from "../user/user-repository"
import {
  COMMITTEE_APPLICATION_APPLICANT_BUFFER_MINUTES,
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES,
  COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS,
  type CommitteeApplication,
  type CommitteeApplicationApplicantDetails,
  type CommitteeApplicationApplicantView,
  CommitteeApplicationApplicantViewSchema,
  type CommitteeApplicationGroup,
  type CommitteeApplicationGroupConfiguration,
  type CommitteeApplicationGroupId,
  type CommitteeApplicationGroupSelectionId,
  type CommitteeApplicationGroupStatus,
  type CommitteeApplicationId,
  type CommitteeApplicationInterview,
  type CommitteeApplicationInterviewAssignment,
  type CommitteeApplicationInterviewBlock,
  type CommitteeApplicationInterviewBlocksSet,
  CommitteeApplicationInterviewBlocksSetSchema,
  type CommitteeApplicationInterviewId,
  type CommitteeApplicationInterviewPlacement,
  CommitteeApplicationInterviewPlacementSchema,
  type CommitteeApplicationInterviewSchedule,
  type CommitteeApplicationOpenPeriod,
  CommitteeApplicationOpenPeriodSchema,
  type CommitteeApplicationPeriod,
  CommitteeApplicationPeriodConfigurationSchema,
  type CommitteeApplicationPeriodCreate,
  CommitteeApplicationPeriodCreateSchema,
  type CommitteeApplicationPeriodId,
  type CommitteeApplicationPeriodTarget,
  type CommitteeApplicationPeriodUpdate,
  CommitteeApplicationPeriodUpdateSchema,
  type CommitteeApplicationSubmit,
  CommitteeApplicationSubmitSchema,
  type CommitteeApplicationUpdate,
  CommitteeApplicationUpdateSchema,
  getInterviewDays,
  type InterviewSlot,
  type InterviewSlotInput,
  InterviewSlotInputSchema,
  isInterviewAvailabilityValid,
  type PublishedGroupMatching,
  PublishedGroupMatchingSchema,
} from "./committee-application"
import type { CommitteeApplicationRepository, PublishedApplicationList } from "./committee-application-repository"
import { reassignCommitteeApplications } from "./committee-application-user-merge"
import {
  findLatestApplicationForApplicant,
  getApplicantDetails,
  getGroupMatchings,
  getInterviewLocation,
  orderApplicationChoices,
} from "./committee-application-views"
import {
  COMMITTEE_APPLICATION_INTERVIEW_PREFERENCE_TOLERANCE,
  type CommitteeApplicationInterviewMatcher,
  type CommitteeApplicationInterviewMatchingInput,
  CommitteeApplicationInterviewMatchingInputSchema,
  getInterviewScheduleScore,
} from "./matcher/committee-application-interview-matching"

interface InterviewActor {
  userId: UserId
  groupIds: GroupId[]
}

export interface CommitteeApplicationInterviewProposal {
  applicationPeriod: CommitteeApplicationPeriod
  input: CommitteeApplicationInterviewMatchingInput
  previousInterviews: CommitteeApplicationInterview[]
  interviews: CommitteeApplicationInterviewAssignment[]
}

export interface CommitteeApplicationInterviewPublication extends CommitteeApplicationInterviewProposal {
  publicationTime: Date
}

export interface CommitteeApplicationService {
  reassignUser(handle: DBHandle, fromUserId: UserId, toUserId: UserId): Promise<void>
  createPeriod(
    handle: DBHandle,
    data: CommitteeApplicationPeriodCreate,
    creatorId: UserId
  ): Promise<CommitteeApplicationPeriod>
  deletePeriod(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId): Promise<void>
  findManyPeriods(handle: DBHandle, page: Pageable, organizerId?: UserId): Promise<CommitteeApplicationPeriod[]>
  findOpenPeriod(handle: DBHandle): Promise<CommitteeApplicationOpenPeriod | null>
  getPeriodById(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationPeriod>
  updatePeriod(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    data: CommitteeApplicationPeriodUpdate
  ): Promise<CommitteeApplicationPeriod>
  findPeriodOrganizerIds(handle: DBHandle, target: CommitteeApplicationPeriodTarget): Promise<UserId[]>

  findManyGroupsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationGroupStatus[]>
  getApplicationGroupById(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId
  ): Promise<CommitteeApplicationGroup>

  submitApplication(handle: DBHandle, userId: UserId, data: CommitteeApplicationSubmit): Promise<CommitteeApplication>
  findManyApplicationsByPeriodId(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    page: Pageable
  ): Promise<CommitteeApplication[]>
  findApplicantView(
    handle: DBHandle,
    userId: UserId,
    applicationPeriodId?: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationApplicantView | null>
  getApplicationById(handle: DBHandle, applicationId: CommitteeApplicationId): Promise<CommitteeApplication>
  isApplicationPublishedToGroup(
    handle: DBHandle,
    applicationId: CommitteeApplicationId,
    applicationGroupId: CommitteeApplicationGroupId
  ): Promise<boolean>
  getApplicantDetailsById(
    handle: DBHandle,
    applicationId: CommitteeApplicationId
  ): Promise<CommitteeApplicationApplicantDetails>
  updateApplication(
    handle: DBHandle,
    userId: UserId,
    applicationId: CommitteeApplicationId,
    data: CommitteeApplicationUpdate
  ): Promise<CommitteeApplication>

  findManyInterviewBlocksByGroupId(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId
  ): Promise<CommitteeApplicationInterviewBlock[]>
  setInterviewBlocks(
    handle: DBHandle,
    applicationGroupId: CommitteeApplicationGroupId,
    data: CommitteeApplicationInterviewBlocksSet
  ): Promise<CommitteeApplicationInterviewBlock[]>

  scheduleInterview(
    handle: DBHandle,
    groupSelectionId: CommitteeApplicationGroupSelectionId,
    data: CommitteeApplicationInterviewPlacement
  ): Promise<CommitteeApplicationInterview>
  cancelInterview(handle: DBHandle, interviewId: CommitteeApplicationInterviewId): Promise<void>
  getInterviewById(
    handle: DBHandle,
    interviewId: CommitteeApplicationInterviewId
  ): Promise<CommitteeApplicationInterview>
  assignInterview(
    handle: DBHandle,
    groupSelectionId: CommitteeApplicationGroupSelectionId,
    data: InterviewSlotInput,
    actor: InterviewActor
  ): Promise<CommitteeApplicationInterview>
  rescheduleInterview(
    handle: DBHandle,
    interviewId: CommitteeApplicationInterviewId,
    data: InterviewSlotInput,
    actor: InterviewActor
  ): Promise<CommitteeApplicationInterview>

  generateInterviews(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationInterviewProposal>
  saveGeneratedInterviews(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    proposal: CommitteeApplicationInterviewProposal
  ): Promise<CommitteeApplicationInterviewSchedule>
  clearInterviews(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId): Promise<void>
  findPublishedGroupMatchings(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    groupIds: GroupId[]
  ): Promise<PublishedGroupMatching[]>
  getInterviewSchedule(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    applicationGroupIds?: CommitteeApplicationGroupId[]
  ): Promise<CommitteeApplicationInterviewSchedule>
  confirmInterviews(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    proposal: CommitteeApplicationInterviewPublication | null
  ): Promise<CommitteeApplicationPeriod>
  prepareInterviewPublication(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationInterviewPublication | null>
  notifyCommitteesOfPublishedInterviews(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<void>
  revertInterviewPublicationAndMatching(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationPeriod>
}

function requireUnpublishedSchedule(applicationPeriod: CommitteeApplicationPeriod) {
  if (applicationPeriod.interviewsPublishedAt !== null) {
    throw new IllegalStateError("Published interviews must be corrected individually")
  }
}

function requireClosedApplications(applicationPeriod: CommitteeApplicationPeriod, currentTime: Date) {
  if (isBefore(currentTime, applicationPeriod.applicationsCloseAt)) {
    throw new FailedPreconditionError("Applications must be closed before scheduling interviews")
  }
}

function validateApplication(
  data: CommitteeApplicationUpdate,
  applicationPeriod: CommitteeApplicationPeriod,
  applicationGroups: CommitteeApplicationGroup[],
  currentTime: Date
) {
  const isWithinApplicationWindow =
    !isBefore(currentTime, applicationPeriod.applicationsOpenAt) &&
    isBefore(currentTime, applicationPeriod.applicationsCloseAt)

  if (
    applicationPeriod.isDraft ||
    !applicationPeriod.isAcceptingApplications ||
    !isWithinApplicationWindow ||
    applicationPeriod.interviewsPublishedAt !== null
  ) {
    throw new FailedPreconditionError("Dette opptaket er ikke åpent for søknader nå.")
  }

  const selectedGroupIds = new Set(data.groupSelections.map((selection) => selection.applicationGroupId))

  if (selectedGroupIds.size !== data.groupSelections.length) {
    throw new InvalidArgumentError("Du kan bare velge hver komité én gang.")
  }

  const exclusiveRanks: number[] = []

  for (const selection of data.groupSelections) {
    const applicationGroup = applicationGroups.find((candidate) => candidate.id === selection.applicationGroupId)

    if (applicationGroup === undefined) {
      throw new InvalidArgumentError("Velg komiteer som deltar i dette opptaket.")
    }

    if (applicationGroup.type === "EXCLUSIVE") {
      if (selection.rank === null) {
        throw new InvalidArgumentError("Eksklusive komiteer må prioriteres.")
      }

      exclusiveRanks.push(selection.rank)
    } else if (selection.rank !== null) {
      throw new InvalidArgumentError("Andre grupper skal ikke prioriteres.")
    }
  }

  const sortedRanks = exclusiveRanks.toSorted((firstRank, secondRank) => firstRank - secondRank)
  const hasTooManyExclusiveGroups = sortedRanks.length > COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS
  const hasContiguousRanks = sortedRanks.every((rank, index) => rank === index + 1)

  if (hasTooManyExclusiveGroups || !hasContiguousRanks) {
    throw new InvalidArgumentError("Velg inntil tre eksklusive komiteer i en sammenhengende prioritert rekkefølge.")
  }

  const hasInvalidAvailability = data.interviewAvailability.some((availability) => {
    return !isInterviewAvailabilityValid(availability, applicationPeriod)
  })

  if (hasInvalidAvailability) {
    throw new InvalidArgumentError("Velg gyldige tidsrom i intervjuperioden som ikke går over midnatt.")
  }
}

function validatePeriodConfiguration(data: CommitteeApplicationPeriodCreate["applicationPeriod"]) {
  if (data.interviewsStartTime >= data.interviewsEndTime) {
    throw new InvalidArgumentError("Interview end time must be after start time")
  }

  const interviewDays = getInterviewDays(data)

  const isApplicationWindowOrdered = isBefore(data.applicationsOpenAt, data.applicationsCloseAt)
  const isInterviewWindowOrdered = isBefore(interviewDays.startsAt, interviewDays.endsAt)
  const hasOverlappingWindows = isBefore(interviewDays.startsAt, data.applicationsCloseAt)

  if (!isApplicationWindowOrdered || !isInterviewWindowOrdered || hasOverlappingWindows) {
    throw new InvalidArgumentError(
      "Application dates must be ordered and interviews must start after the application window"
    )
  }
}

function validateGroupConfigurations(groups: CommitteeApplicationGroupConfiguration[]) {
  if (new Set(groups.map((group) => group.groupId)).size !== groups.length) {
    throw new InvalidArgumentError("A group may only participate once in an application period")
  }
}

function haveSameRepresentativeIds(left: readonly string[], right: readonly string[]) {
  if (left.length !== right.length) {
    return false
  }

  const rightIds = new Set(right)

  return left.every((userId) => rightIds.has(userId))
}

function withoutRepresentativeIds(group: CommitteeApplicationGroupConfiguration) {
  const { representativeIds: _representativeIds, ...groupData } = group

  return groupData
}

function validateInterviewAssignment(
  applicationPeriod: CommitteeApplicationPeriod,
  input: CommitteeApplicationInterviewMatchingInput,
  assignment: CommitteeApplicationInterviewAssignment,
  interviews: InterviewSlot[]
) {
  if (isBefore(assignment.startsAt, getCurrentUTC())) {
    throw new InvalidArgumentError("Interviews cannot be scheduled in the past")
  }

  if (!isInterviewAvailabilityValid(assignment, applicationPeriod)) {
    throw new InvalidArgumentError("The interview must be within the interview window")
  }

  const selection = input.groupSelections.find((candidate) => candidate.id === assignment.groupSelectionId)
  const applicationGroup = input.groups.find((candidate) => candidate.id === assignment.applicationGroupId)
  const interviewBlock = input.interviewBlocks.find((candidate) => candidate.id === assignment.interviewBlockId)

  if (
    selection === undefined ||
    applicationGroup === undefined ||
    interviewBlock === undefined ||
    selection.applicationGroupId !== assignment.applicationGroupId ||
    interviewBlock.applicationGroupId !== assignment.applicationGroupId
  ) {
    throw new InvalidArgumentError("The selected interview block must belong to the selected committee")
  }

  const durationMinutes = COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[applicationGroup.interviewDuration]
  const expectedEnd = addMinutes(assignment.startsAt, durationMinutes)
  const isOutsideBlock =
    isBefore(assignment.startsAt, interviewBlock.startsAt) || isAfter(assignment.endsAt, interviewBlock.endsAt)

  if (!isEqual(assignment.endsAt, expectedEnd) || isOutsideBlock) {
    throw new InvalidArgumentError(
      "The interview must fit inside its block and have the committee's configured duration"
    )
  }

  const availability = input.availabilityBlocks
    .filter((block) => block.applicationId === selection.applicationId)
    .toSorted((firstBlock, secondBlock) => compareAsc(firstBlock.startsAt, secondBlock.startsAt))
  let coveredUntil = assignment.startsAt

  for (const interval of availability) {
    if (interval.startsAt <= coveredUntil && interval.endsAt > coveredUntil) {
      coveredUntil = interval.endsAt
    }
  }

  if (coveredUntil < assignment.endsAt) {
    throw new InvalidArgumentError("The interview must fit within the applicant's availability")
  }

  for (const existingInterview of interviews) {
    if (existingInterview.groupSelectionId === assignment.groupSelectionId) {
      throw new InvalidArgumentError("This selection already has an interview")
    }

    const existingSelection = input.groupSelections.find(
      (candidate) => candidate.id === existingInterview.groupSelectionId
    )

    if (
      existingSelection?.applicationId === selection.applicationId &&
      assignment.startsAt < addMinutes(existingInterview.endsAt, COMMITTEE_APPLICATION_APPLICANT_BUFFER_MINUTES) &&
      addMinutes(assignment.endsAt, COMMITTEE_APPLICATION_APPLICANT_BUFFER_MINUTES) > existingInterview.startsAt
    ) {
      throw new InvalidArgumentError("The applicant must have at least 15 minutes between interviews")
    }

    const existingBlock = input.interviewBlocks.find((candidate) => candidate.id === existingInterview.interviewBlockId)

    if (
      existingInterview.applicationGroupId === interviewBlock.applicationGroupId &&
      (existingInterview.roomOverride ?? existingBlock?.locationName)?.trim().toLowerCase() ===
        interviewBlock.locationName.trim().toLowerCase() &&
      assignment.startsAt < existingInterview.endsAt &&
      assignment.endsAt > existingInterview.startsAt
    ) {
      throw new InvalidArgumentError("The committee's interview room is already occupied")
    }
  }
}

function matchingInputVersion(input: CommitteeApplicationInterviewMatchingInput) {
  return JSON.stringify({
    applications: input.applications.toSorted((first, second) => first.id.localeCompare(second.id)),
    groups: input.groups.toSorted((first, second) => first.id.localeCompare(second.id)),
    groupSelections: input.groupSelections.toSorted((first, second) => first.id.localeCompare(second.id)),
    availabilityBlocks: input.availabilityBlocks.toSorted((first, second) => {
      const applicationOrder = first.applicationId.localeCompare(second.applicationId)

      if (applicationOrder !== 0) {
        return applicationOrder
      }

      const startOrder = first.startsAt.getTime() - second.startsAt.getTime()

      if (startOrder !== 0) {
        return startOrder
      }

      return first.endsAt.getTime() - second.endsAt.getTime()
    }),
    interviewBlocks: input.interviewBlocks.toSorted((first, second) => first.id.localeCompare(second.id)),
  })
}

function interviewScheduleVersion(interviews: CommitteeApplicationInterview[]) {
  return JSON.stringify(interviews.toSorted((first, second) => first.id.localeCompare(second.id)))
}

function buildApplication(
  applicationPeriodId: CommitteeApplicationPeriodId,
  userId: UserId,
  data: CommitteeApplicationUpdate,
  existing?: CommitteeApplication
): CommitteeApplication {
  const now = getCurrentUTC()
  const groupSelections = data.groupSelections.map((selection) => ({
    id: randomUUID(),
    ...selection,
  }))

  return {
    id: existing?.id ?? randomUUID(),
    applicationPeriodId,
    userId,
    aboutMe: data.aboutMe,
    studyYear: data.studyYear,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    groupSelections,
    availabilityBlocks: data.interviewAvailability,
  }
}

export function buildPublishedApplicationLists(
  groups: Pick<CommitteeApplicationGroup, "id">[],
  groupSelections: CommitteeApplicationInterviewMatchingInput["groupSelections"]
): PublishedApplicationList[] {
  const selectionsByGroup = Map.groupBy(groupSelections, (selection) => selection.applicationGroupId)

  return groups.map((group) => {
    const selections = selectionsByGroup.get(group.id) ?? []
    const applicationIds = selections.map((selection) => selection.applicationId)

    return {
      applicationGroupId: group.id,
      applicationIds,
    }
  })
}

function formatApplicantCountLabel(count: number) {
  if (count === 1) {
    return "1 søker"
  }

  return `${count} søkere`
}

function getApplicantContact(applicant: { name: string; phone: string | null; email: string | null }) {
  return {
    applicantName: applicant.name,
    phone: applicant.phone !== null && applicant.phone !== "" ? applicant.phone : null,
    email: applicant.email !== null && applicant.email !== "" ? applicant.email : null,
  }
}

export function getCommitteeApplicationService(
  repository: CommitteeApplicationRepository,
  userRepository: UserRepository,
  groupRepository: GroupRepository,
  interviewMatcher: CommitteeApplicationInterviewMatcher | undefined,
  emailService: EmailService,
  webOrigin: string
): CommitteeApplicationService {
  const logger = getLogger("committee-application-service")
  async function requireOrganizerIds(handle: DBHandle, organizerIds: readonly string[]) {
    const uniqueOrganizerIds = [...new Set(organizerIds)]

    if (uniqueOrganizerIds.length === 0) {
      throw new InvalidArgumentError("A period must have at least one organizer")
    }

    for (const organizerId of uniqueOrganizerIds) {
      const user = await userRepository.findById(handle, organizerId)

      if (user === null) {
        throw new InvalidArgumentError("The organizer must be an existing user")
      }
    }

    return uniqueOrganizerIds
  }

  async function requireRepresentativeIds(handle: DBHandle, groupId: string, representativeIds: readonly string[]) {
    const uniqueRepresentativeIds = [...new Set(representativeIds)]

    for (const representativeId of uniqueRepresentativeIds) {
      const user = await userRepository.findById(handle, representativeId)
      if (user === null) {
        throw new InvalidArgumentError("The representative must be an existing user")
      }

      const membership = await groupRepository.findActiveGroupMembership(handle, groupId, representativeId)
      if (membership === null) {
        throw new InvalidArgumentError("A representative must be an active member of the committee")
      }
    }

    return uniqueRepresentativeIds
  }

  async function requireGroupConfigurations(handle: DBHandle, groups: CommitteeApplicationGroupConfiguration[]) {
    validateGroupConfigurations(groups)

    const groupsWithRepresentatives: CommitteeApplicationGroupConfiguration[] = []

    for (const group of groups) {
      groupsWithRepresentatives.push({
        ...group,
        representativeIds: await requireRepresentativeIds(handle, group.groupId, group.representativeIds),
      })
    }

    return groupsWithRepresentatives
  }

  async function setPeriodGroups(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    groups: CommitteeApplicationGroupConfiguration[],
    existingGroups: CommitteeApplicationGroup[]
  ) {
    validateGroupConfigurations(groups)

    const removedGroupIds: CommitteeApplicationGroupId[] = []
    const changedGroupIds = new Set<CommitteeApplicationGroupId>()

    for (const existingGroup of existingGroups) {
      const incomingGroup = groups.find((candidate) => candidate.groupId === existingGroup.groupId)

      if (incomingGroup === undefined) {
        removedGroupIds.push(existingGroup.id)
        changedGroupIds.add(existingGroup.id)
      } else if (incomingGroup.type !== existingGroup.type) {
        changedGroupIds.add(existingGroup.id)
      }
    }

    if (changedGroupIds.size > 0) {
      const applications = await repository.findManyByPeriodId(handle, applicationPeriodId)
      const selections = applications.flatMap((application) => application.groupSelections)
      const hasAffectedApplicants = selections.some((selection) => changedGroupIds.has(selection.applicationGroupId))

      if (hasAffectedApplicants) {
        throw new FailedPreconditionError("Groups with applicants cannot be removed or change selection policy")
      }
    }

    if (removedGroupIds.length > 0) {
      await repository.deleteGroups(handle, removedGroupIds)
    }

    for (const group of groups) {
      const existingGroup = existingGroups.find((candidate) => candidate.groupId === group.groupId)

      if (existingGroup !== undefined) {
        await repository.updateGroup(handle, existingGroup.id, withoutRepresentativeIds(group))
        await repository.replaceGroupRepresentatives(handle, existingGroup.id, group.representativeIds)
      }
    }

    const addedGroups = groups.filter(
      (group) => !existingGroups.some((existingGroup) => existingGroup.groupId === group.groupId)
    )

    if (addedGroups.length > 0) {
      await createPeriodGroups(handle, applicationPeriodId, addedGroups)
    }
  }

  async function createPeriodGroups(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    groups: CommitteeApplicationGroupConfiguration[]
  ) {
    const createdGroups = await repository.createGroups(
      handle,
      applicationPeriodId,
      groups.map(withoutRepresentativeIds)
    )

    for (const createdGroup of createdGroups) {
      const configuration = groups.find((group) => group.groupId === createdGroup.groupId)

      if (configuration === undefined) {
        continue
      }

      await repository.replaceGroupRepresentatives(handle, createdGroup.id, configuration.representativeIds)
    }
  }

  async function getMatchingInput(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
    const [storedApplications, groups] = await Promise.all([
      repository.findManyByPeriodId(handle, applicationPeriodId),
      repository.findManyGroupsWithInterviewBlocksByPeriodId(handle, applicationPeriodId),
    ])
    const applications = storedApplications.map(orderApplicationChoices)
    const groupSelections = applications.flatMap((application) =>
      application.groupSelections.map((selection) => ({
        ...selection,
        applicationId: application.id,
      }))
    )
    const availabilityBlocks = applications.flatMap((application) =>
      application.availabilityBlocks.map((block) => ({
        ...block,
        applicationId: application.id,
      }))
    )
    const interviewBlocks = groups.flatMap((group) => group.interviewBlocks)
    const input = {
      publicationReferenceTime: getCurrentUTC(),
      applications: applications.map(({ id }) => ({ id })),
      groups,
      groupSelections,
      availabilityBlocks,
      interviewBlocks,
    }

    return parseOrReport(CommitteeApplicationInterviewMatchingInputSchema, input, { isSensitive: true })
  }

  async function findGroupSelectionById(handle: DBHandle, groupSelectionId: CommitteeApplicationGroupSelectionId) {
    const application = await repository.findByGroupSelectionId(handle, groupSelectionId)

    const selection = application?.groupSelections.find((candidate) => candidate.id === groupSelectionId)

    if (application === null || selection === undefined) {
      return null
    }

    return {
      applicationId: application.id,
      applicationPeriodId: application.applicationPeriodId,
      applicationGroupId: selection.applicationGroupId,
    }
  }

  async function getInterviewContext(
    handle: DBHandle,
    groupSelectionId: CommitteeApplicationGroupSelectionId,
    actor: InterviewActor
  ) {
    const selection = await findGroupSelectionById(handle, groupSelectionId)

    if (selection === null) {
      throw new NotFoundError("The interview's selection was not found")
    }

    const { applicationGroupId, applicationPeriodId, applicationId } = selection
    const period = await repository.findPeriodById(handle, applicationPeriodId)

    if (period === null) {
      throw new NotFoundError("The application period was not found")
    }

    if (!canManageCommitteeApplicationPeriod(actor.userId, period.organizerIds)) {
      const publishedGroups = await repository.findPublishedGroupIdsByPeriodId(handle, period.id, actor.groupIds)

      if (!publishedGroups.includes(applicationGroupId)) {
        throw new ForbiddenError("You cannot manage interviews for this committee")
      }

      const publishedApplications = await repository.findPublishedApplicationIdsByGroupId(handle, applicationGroupId)

      if (!publishedApplications.includes(applicationId)) {
        throw new ForbiddenError("This application is unavailable to this committee")
      }
    }

    const blocks = await repository.findManyInterviewBlocksByGroupId(handle, applicationGroupId)
    const blocksById = new Map(blocks.map((block) => [block.id, block]))

    const interviews = await repository.findManyInterviewsByPeriodId(handle, period.id)

    return { applicationGroupId, period, blocksById, interviews }
  }

  function requireAvailableRoom(
    { applicationGroupId, blocksById, interviews }: Awaited<ReturnType<typeof getInterviewContext>>,
    { startsAt, locationName }: InterviewSlotInput,
    endsAt: Date,
    interviewId?: CommitteeApplicationInterviewId
  ) {
    const isRoomOccupied = interviews.some((other) => {
      if (other.id === interviewId || other.applicationGroupId !== applicationGroupId) {
        return false
      }

      if (other.endsAt <= startsAt || other.startsAt >= endsAt) {
        return false
      }

      const room = getInterviewLocation(other, blocksById)

      return room.locationName.trim().toLowerCase() === locationName.toLowerCase()
    })

    if (isRoomOccupied) {
      throw new AlreadyExistsError("Rommet er opptatt på dette tidspunktet. Velg et annet rom.")
    }
  }

  async function validateInterviewProposal(
    handle: DBHandle,
    applicationPeriod: CommitteeApplicationPeriod,
    proposal: CommitteeApplicationInterviewProposal
  ) {
    requireUnpublishedSchedule(applicationPeriod)
    requireClosedApplications(applicationPeriod, getCurrentUTC())

    const input = await getMatchingInput(handle, applicationPeriod.id)
    const currentInterviews = await repository.findManyInterviewsByPeriodId(handle, applicationPeriod.id)
    const isPeriodUnchanged =
      applicationPeriod.id === proposal.applicationPeriod.id &&
      applicationPeriod.updatedAt.getTime() === proposal.applicationPeriod.updatedAt.getTime()
    const isInputUnchanged = matchingInputVersion(input) === matchingInputVersion(proposal.input)
    const isScheduleUnchanged =
      interviewScheduleVersion(currentInterviews) === interviewScheduleVersion(proposal.previousInterviews)

    if (!isPeriodUnchanged || !isInputUnchanged || !isScheduleUnchanged) {
      throw new FailedPreconditionError(
        "The application period or schedule changed during matching. Generate a fresh draft."
      )
    }

    for (const assignment of proposal.interviews) {
      validateInterviewAssignment(
        applicationPeriod,
        input,
        assignment,
        proposal.interviews.filter((candidate) => candidate !== assignment)
      )
    }
  }

  return {
    async reassignUser(handle, fromUserId, toUserId) {
      await reassignCommitteeApplications(handle, repository, fromUserId, toUserId)
    },

    async createPeriod(handle, data, creatorId) {
      const configuration = CommitteeApplicationPeriodCreateSchema.parse(data)

      validatePeriodConfiguration(configuration.applicationPeriod)

      const groups = await requireGroupConfigurations(handle, configuration.groups)

      const organizerIds = await requireOrganizerIds(handle, configuration.organizerIds ?? [creatorId])

      const applicationPeriod = await repository.createPeriod(handle, configuration.applicationPeriod, organizerIds)

      await createPeriodGroups(handle, applicationPeriod.id, groups)

      return applicationPeriod
    },

    async deletePeriod(handle, applicationPeriodId) {
      await this.getPeriodById(handle, applicationPeriodId)

      await repository.deletePeriod(handle, applicationPeriodId)
    },

    async findManyPeriods(handle, page, organizerId) {
      return repository.findManyPeriods(handle, page, organizerId)
    },

    async findOpenPeriod(handle) {
      const applicationPeriod = await repository.findOpenPeriod(handle, getCurrentUTC())

      if (applicationPeriod === null) {
        return null
      }

      const groups = applicationPeriod.groups.map((applicationGroup) => {
        return {
          id: applicationGroup.id,
          type: applicationGroup.type,
          name: getGroupDisplayName(applicationGroup.group),
          description: applicationGroup.group.description,
          imageUrl: applicationGroup.group.imageUrl,
        }
      })

      return parseOrReport(CommitteeApplicationOpenPeriodSchema, {
        ...applicationPeriod,
        groups,
      })
    },

    async getPeriodById(handle, applicationPeriodId) {
      const applicationPeriod = await repository.findPeriodById(handle, applicationPeriodId)

      if (applicationPeriod === null) {
        throw new NotFoundError(`CommitteeApplicationPeriod(ID=${applicationPeriodId}) not found`)
      }

      return applicationPeriod
    },

    async updatePeriod(handle, applicationPeriodId, data) {
      const configuration = CommitteeApplicationPeriodUpdateSchema.parse(data)

      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      const isUpdatingPeriod =
        Object.keys(configuration.applicationPeriod).length > 0 || configuration.groups !== undefined

      // Organizers can still be changed after interviews are published. Period dates, groups,
      // and the rest of the configuration cannot.
      if (isUpdatingPeriod) {
        requireUnpublishedSchedule(applicationPeriod)
      }

      const updatedConfiguration = CommitteeApplicationPeriodConfigurationSchema.parse({
        ...applicationPeriod,
        ...configuration.applicationPeriod,
      })

      validatePeriodConfiguration(updatedConfiguration)

      const organizerIds =
        configuration.organizerIds === undefined
          ? applicationPeriod.organizerIds
          : await requireOrganizerIds(handle, configuration.organizerIds)

      const previousInterviewDays = getInterviewDays(applicationPeriod)
      const updatedInterviewDays = getInterviewDays(updatedConfiguration)
      const isInterviewWindowChanged =
        !isEqual(previousInterviewDays.startsAt, updatedInterviewDays.startsAt) ||
        !isEqual(previousInterviewDays.endsAt, updatedInterviewDays.endsAt) ||
        applicationPeriod.interviewsStartTime !== updatedConfiguration.interviewsStartTime ||
        applicationPeriod.interviewsEndTime !== updatedConfiguration.interviewsEndTime

      if (isInterviewWindowChanged) {
        const matchingInput = await getMatchingInput(handle, applicationPeriodId)

        const isInterviewBlockConfigurationValid = matchingInput.interviewBlocks.every((block) => {
          return isInterviewAvailabilityValid(block, updatedConfiguration)
        })
        const isApplicantAvailabilityValid = matchingInput.availabilityBlocks.every((availability) => {
          return isInterviewAvailabilityValid(availability, updatedConfiguration)
        })

        if (!isInterviewBlockConfigurationValid || !isApplicantAvailabilityValid) {
          throw new FailedPreconditionError(
            "The new interview dates or hours would invalidate applicant availability or interview blocks"
          )
        }
      }

      let existingGroups: CommitteeApplicationGroup[] = []

      if (configuration.groups !== undefined) {
        existingGroups = await repository.findManyGroupsByPeriodId(handle, applicationPeriodId)
      }

      const incomingGroups =
        configuration.groups === undefined ? undefined : await requireGroupConfigurations(handle, configuration.groups)

      const isGroupConfigurationChanged =
        incomingGroups !== undefined &&
        (incomingGroups.length !== existingGroups.length ||
          incomingGroups.some((group) => {
            const existingGroup = existingGroups.find((candidate) => candidate.groupId === group.groupId)

            return (
              existingGroup === undefined ||
              existingGroup.type !== group.type ||
              existingGroup.interviewDuration !== group.interviewDuration
            )
          }))
      const isApplicationWindowChanged =
        !isEqual(applicationPeriod.applicationsOpenAt, updatedConfiguration.applicationsOpenAt) ||
        !isEqual(applicationPeriod.applicationsCloseAt, updatedConfiguration.applicationsCloseAt)

      if (isInterviewWindowChanged || isGroupConfigurationChanged || isApplicationWindowChanged) {
        await repository.deleteInterviewsByPeriodId(handle, applicationPeriodId)
      }

      if (incomingGroups !== undefined && isGroupConfigurationChanged) {
        await setPeriodGroups(handle, applicationPeriodId, incomingGroups, existingGroups)
      } else if (incomingGroups !== undefined) {
        for (const group of incomingGroups) {
          const existingGroup = existingGroups.find((candidate) => candidate.groupId === group.groupId)

          if (
            existingGroup !== undefined &&
            !haveSameRepresentativeIds(existingGroup.representativeIds, group.representativeIds)
          ) {
            await repository.replaceGroupRepresentatives(handle, existingGroup.id, group.representativeIds)
          }
        }
      }

      return repository.updatePeriod(handle, applicationPeriodId, configuration.applicationPeriod, organizerIds)
    },

    async findPeriodOrganizerIds(handle, target) {
      return repository.findPeriodOrganizerIds(handle, target)
    },

    async findManyGroupsByPeriodId(handle, applicationPeriodId) {
      await this.getPeriodById(handle, applicationPeriodId)

      const applicationGroups = await repository.findManyGroupsWithInterviewBlocksByPeriodId(
        handle,
        applicationPeriodId
      )

      return applicationGroups.map((applicationGroup) => {
        const { interviewBlocks, ...group } = applicationGroup
        const interviewMinutes = interviewBlocks.reduce((total, block) => {
          return total + differenceInMinutes(block.endsAt, block.startsAt)
        }, 0)
        const hasAllValidRooms =
          interviewBlocks.length > 0 &&
          interviewBlocks.every((block) => {
            return hasValidMazemapRoom(block.locationName, block.locationUrl)
          })

        return {
          ...group,
          interviewBlockCount: interviewBlocks.length,
          interviewBlocksUpdatedAt: interviewBlocks.at(0)?.updatedAt ?? null,
          interviewMinutes,
          hasAllValidRooms,
        }
      })
    },

    async getApplicationGroupById(handle, applicationGroupId) {
      const applicationGroup = await repository.findGroupById(handle, applicationGroupId)

      if (applicationGroup === null) {
        throw new NotFoundError(`CommitteeApplicationGroup(ID=${applicationGroupId}) not found`)
      }

      return applicationGroup
    },

    async submitApplication(handle, userId, data) {
      const submission = CommitteeApplicationSubmitSchema.parse(data)

      const applicationPeriod = await this.getPeriodById(handle, submission.applicationPeriodId)

      const applicationGroups = await repository.findManyGroupsByPeriodId(handle, applicationPeriod.id)

      validateApplication(submission, applicationPeriod, applicationGroups, getCurrentUTC())

      try {
        const application = buildApplication(applicationPeriod.id, userId, submission)
        const created = await repository.create(handle, application)

        return orderApplicationChoices(created)
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new AlreadyExistsError("Du har allerede sendt inn en søknad til dette opptaket.")
        }

        throw error
      }
    },

    async findManyApplicationsByPeriodId(handle, applicationPeriodId, page) {
      await this.getPeriodById(handle, applicationPeriodId)

      const applications = await repository.findManyByPeriodId(handle, applicationPeriodId, page)

      return applications.map(orderApplicationChoices)
    },

    async findApplicantView(handle, userId, applicationPeriodId) {
      const application = await findLatestApplicationForApplicant(handle, repository, userId, applicationPeriodId)

      if (application === null) {
        return null
      }

      const groups = application.groupSelections.map((selection) => {
        const interview = application.applicationPeriod.interviewsPublishedAt === null ? null : selection.interview
        const { group } = selection.applicationGroup

        return {
          id: selection.applicationGroup.id,
          name: getGroupDisplayName(group),
          imageUrl: group.imageUrl,
          pageUrl: createGroupPageUrl(group),
          rank: selection.rank,
          interview,
        }
      })

      const applicantView = {
        ...application,
        applicationPeriodName: application.applicationPeriod.name,
        applicationsCloseAt: application.applicationPeriod.applicationsCloseAt,
        interviewsPublishedAt: application.applicationPeriod.interviewsPublishedAt,
        groups,
      }

      return parseOrReport(CommitteeApplicationApplicantViewSchema, applicantView, { isSensitive: true })
    },

    async getApplicationById(handle, applicationId) {
      const application = await repository.findById(handle, applicationId)

      if (application === null) {
        throw new NotFoundError(`CommitteeApplication(ID=${applicationId}) not found`)
      }

      return orderApplicationChoices(application)
    },

    async isApplicationPublishedToGroup(handle, applicationId, applicationGroupId) {
      const applicationIds = await repository.findPublishedApplicationIdsByGroupId(handle, applicationGroupId)

      return applicationIds.includes(applicationId)
    },

    async getApplicantDetailsById(handle, applicationId) {
      const stored = await repository.findWithInterviewsById(handle, applicationId)

      if (stored === null) {
        throw new NotFoundError(`CommitteeApplication(ID=${applicationId}) not found`)
      }

      return getApplicantDetails(handle, repository, stored)
    },

    async updateApplication(handle, userId, applicationId, data) {
      const update = CommitteeApplicationUpdateSchema.parse(data)

      const application = await this.getApplicationById(handle, applicationId)

      if (application.userId !== userId) {
        throw new NotFoundError(`CommitteeApplication(ID=${applicationId}) not found`)
      }

      const applicationPeriod = await this.getPeriodById(handle, application.applicationPeriodId)

      const applicationGroups = await repository.findManyGroupsByPeriodId(handle, applicationPeriod.id)

      validateApplication(update, applicationPeriod, applicationGroups, getCurrentUTC())

      const changes = buildApplication(applicationPeriod.id, userId, update, application)
      const updated = await repository.update(handle, changes)

      return orderApplicationChoices(updated)
    },

    async findManyInterviewBlocksByGroupId(handle, applicationGroupId) {
      await this.getApplicationGroupById(handle, applicationGroupId)

      return repository.findManyInterviewBlocksByGroupId(handle, applicationGroupId)
    },

    async setInterviewBlocks(handle, applicationGroupId, data) {
      const configuration = CommitteeApplicationInterviewBlocksSetSchema.parse(data)
      const blocks = configuration.interviewBlocks

      const applicationGroup = await this.getApplicationGroupById(handle, applicationGroupId)

      const applicationPeriod = await this.getPeriodById(handle, applicationGroup.applicationPeriodId)

      requireUnpublishedSchedule(applicationPeriod)

      if (!isBefore(getCurrentUTC(), applicationPeriod.applicationsCloseAt)) {
        throw new FailedPreconditionError("Interview availability is locked once the application period has closed")
      }

      const retainedBlockIds = blocks.map((block) => block.id)
      const hasDuplicateBlockIds = new Set(retainedBlockIds).size !== retainedBlockIds.length
      const hasInvalidBlockTimes = blocks.some((block) => !isInterviewAvailabilityValid(block, applicationPeriod))

      if (hasDuplicateBlockIds || hasInvalidBlockTimes) {
        throw new InvalidArgumentError("Interview blocks need unique IDs and times within the interview window")
      }

      for (const block of blocks) {
        const existingBlock = await repository.findInterviewBlockById(handle, block.id)

        if (existingBlock !== null && existingBlock.applicationGroupId !== applicationGroupId) {
          throw new InvalidArgumentError("The interview block belongs to another committee")
        }
      }

      await repository.deleteInterviewsByPeriodId(handle, applicationPeriod.id)

      await repository.updateGroup(handle, applicationGroupId, {
        groupId: applicationGroup.groupId,
        type: applicationGroup.type,
        interviewDuration: configuration.interviewDuration,
      })

      await repository.deleteInterviewBlocksExcept(handle, applicationGroupId, retainedBlockIds)

      for (const block of blocks) {
        await repository.upsertInterviewBlock(handle, applicationGroupId, block)
      }

      return repository.findManyInterviewBlocksByGroupId(handle, applicationGroupId)
    },

    async scheduleInterview(handle, groupSelectionId, data) {
      const placement = CommitteeApplicationInterviewPlacementSchema.parse(data)

      const selection = await findGroupSelectionById(handle, groupSelectionId)

      if (selection === null) {
        throw new NotFoundError(`CommitteeApplicationGroupSelection(ID=${groupSelectionId}) not found`)
      }

      const applicationPeriod = await this.getPeriodById(handle, selection.applicationPeriodId)

      requireClosedApplications(applicationPeriod, getCurrentUTC())

      const assignment = {
        ...placement,
        groupSelectionId,
        applicationGroupId: selection.applicationGroupId,
      }

      const matchingInput = await getMatchingInput(handle, selection.applicationPeriodId)

      const interviews = await repository.findManyInterviewsByPeriodId(handle, selection.applicationPeriodId)

      validateInterviewAssignment(applicationPeriod, matchingInput, assignment, interviews)

      return repository.createInterview(handle, assignment)
    },

    async cancelInterview(handle, interviewId) {
      await this.getInterviewById(handle, interviewId)

      await repository.deleteInterview(handle, interviewId)
    },

    async getInterviewById(handle, interviewId) {
      const interview = await repository.findInterviewById(handle, interviewId)

      if (interview === null) {
        throw new NotFoundError(`CommitteeApplicationInterview(ID=${interviewId}) not found`)
      }

      return interview
    },

    async assignInterview(handle, groupSelectionId, data, actor) {
      const slot = InterviewSlotInputSchema.parse(data)
      const context = await getInterviewContext(handle, groupSelectionId, actor)

      if (context.period.interviewsPublishedAt === null) {
        throw new FailedPreconditionError("Publish the schedule before assigning extra interviews")
      }

      const hasInterview = context.interviews.some((interview) => interview.groupSelectionId === groupSelectionId)

      if (hasInterview) {
        throw new AlreadyExistsError("Søkeren har allerede et intervju med denne komiteen.")
      }

      const group = await this.getApplicationGroupById(handle, context.applicationGroupId)
      const duration = COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[group.interviewDuration]
      const endsAt = addMinutes(slot.startsAt, duration)

      requireAvailableRoom(context, slot, endsAt)

      return repository.createInterview(handle, {
        groupSelectionId,
        applicationGroupId: group.id,
        interviewBlockId: null,
        startsAt: slot.startsAt,
        endsAt,
        roomOverride: slot.locationName,
        roomOverrideUrl: slot.locationUrl ?? null,
      })
    },

    async rescheduleInterview(handle, interviewId, data, actor) {
      const slot = InterviewSlotInputSchema.parse(data)
      const { startsAt, locationName } = slot
      const interview = await this.getInterviewById(handle, interviewId)
      const context = await getInterviewContext(handle, interview.groupSelectionId, actor)

      if (context.applicationGroupId !== interview.applicationGroupId) {
        throw new NotFoundError("The interview's selection was not found")
      }

      const { blocksById } = context
      const previous = getInterviewLocation(interview, blocksById)
      let locationUrl = previous.locationUrl

      if (slot.locationUrl !== undefined) {
        locationUrl = slot.locationUrl
      } else if (locationName !== previous.locationName) {
        locationUrl = null
      }

      if (
        isEqual(interview.startsAt, startsAt) &&
        previous.locationName === locationName &&
        previous.locationUrl === locationUrl
      ) {
        return interview
      }

      const duration = differenceInMinutes(interview.endsAt, interview.startsAt)
      const endsAt = addMinutes(startsAt, duration)

      requireAvailableRoom(context, slot, endsAt, interviewId)

      const user = await userRepository.findById(handle, actor.userId)
      const move = {
        startsAt: interview.startsAt,
        endsAt: interview.endsAt,
        locationName: previous.locationName,
        movedAt: getCurrentUTC(),
        movedById: actor.userId,
        movedByName: user?.name ?? user?.username ?? actor.userId,
      }

      const originalBlock = interview.interviewBlockId === null ? undefined : blocksById.get(interview.interviewBlockId)
      const isOriginalRoom =
        originalBlock !== undefined &&
        locationName === originalBlock.locationName &&
        (locationUrl === null || locationUrl === originalBlock.locationUrl)

      return repository.updateInterview(handle, interviewId, {
        ...interview,
        startsAt,
        endsAt,
        roomOverride: isOriginalRoom ? undefined : locationName,
        roomOverrideUrl: isOriginalRoom ? undefined : locationUrl,
        moveHistory: [move, ...(interview.moveHistory ?? [])],
      })
    },

    async generateInterviews(handle, applicationPeriodId) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      requireUnpublishedSchedule(applicationPeriod)

      requireClosedApplications(applicationPeriod, getCurrentUTC())

      if (interviewMatcher === undefined) {
        throw new IllegalStateError("Interview matching is not configured")
      }

      const input = await getMatchingInput(handle, applicationPeriodId)
      const previousInterviews = await repository.findManyInterviewsByPeriodId(handle, applicationPeriodId)

      const result = await interviewMatcher(input)

      for (const assignment of result.interviews) {
        validateInterviewAssignment(
          applicationPeriod,
          input,
          assignment,
          result.interviews.filter((candidate) => candidate !== assignment)
        )
      }

      return {
        applicationPeriod,
        input,
        previousInterviews,
        interviews: result.interviews,
      }
    },

    async saveGeneratedInterviews(handle, applicationPeriodId, proposal) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      await validateInterviewProposal(handle, applicationPeriod, proposal)
      await repository.deleteInterviewsByPeriodId(handle, applicationPeriodId)

      if (proposal.interviews.length > 0) {
        await repository.createManyInterviews(handle, applicationPeriodId, proposal.interviews)
      }

      return this.getInterviewSchedule(handle, applicationPeriodId)
    },

    async clearInterviews(handle, applicationPeriodId) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      requireUnpublishedSchedule(applicationPeriod)

      await repository.deleteInterviewsByPeriodId(handle, applicationPeriodId)
    },

    async findPublishedGroupMatchings(handle, applicationPeriodId, groupIds) {
      const applicationGroupIds = await repository.findPublishedGroupIdsByPeriodId(
        handle,
        applicationPeriodId,
        groupIds
      )

      if (applicationGroupIds.length === 0) {
        return []
      }

      const schedule = await this.getInterviewSchedule(handle, applicationPeriodId, applicationGroupIds)

      return parseOrReport(PublishedGroupMatchingSchema.array(), schedule.groups, { isSensitive: true })
    },

    async getInterviewSchedule(handle, applicationPeriodId, applicationGroupIds) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      const groups = await getGroupMatchings(handle, repository, applicationPeriodId, applicationGroupIds)

      return {
        applicationPeriodId,
        interviewsPublishedAt: applicationPeriod.interviewsPublishedAt,
        groups,
        totalWantedInterviews: groups.reduce((total, group) => total + group.totalApplicants, 0),
        matchedInterviews: groups.reduce((total, group) => total + group.matchedApplicants, 0),
      }
    },

    async confirmInterviews(handle, applicationPeriodId, proposal) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      if (applicationPeriod.interviewsPublishedAt !== null) {
        return applicationPeriod
      }

      if (proposal === null) {
        throw new FailedPreconditionError("The publication state changed. Review the schedule again.")
      }

      const proposalExpiresAt = addMinutes(proposal.publicationTime, 1)

      if (isAfter(getCurrentUTC(), proposalExpiresAt)) {
        throw new FailedPreconditionError("The publication check expired. Confirm the schedule again.")
      }

      await validateInterviewProposal(handle, applicationPeriod, proposal)

      const lists = buildPublishedApplicationLists(proposal.input.groups, proposal.input.groupSelections)

      await repository.updatePublishedApplicationLists(handle, applicationPeriodId, lists)

      return repository.setInterviewsPublishedAt(handle, applicationPeriodId, proposal.publicationTime)
    },

    async notifyCommitteesOfPublishedInterviews(handle, applicationPeriodId) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)
      const schedule = await this.getInterviewSchedule(handle, applicationPeriodId)
      const groups = await groupRepository.findManyBySlugs(
        handle,
        schedule.groups.map((matching) => matching.groupId)
      )
      const groupsBySlug = new Map(groups.map((group) => [group.slug, group]))

      await Promise.all(
        schedule.groups.map(async (matching) => {
          if (matching.totalApplicants === 0) {
            return
          }

          const group = groupsBySlug.get(matching.groupId)

          if (group === undefined) {
            logger.warn("Skipping published interview email because Group(ID=%s) was not found", matching.groupId)
            return
          }

          if (group.email === null || group.email === "") {
            logger.warn("Group(ID=%s) does not have an email, cannot send published interview email", group.slug)
            return
          }

          const groupName = getGroupDisplayName(group)
          const interviewsUrl = new URL(
            `/admin/opptak/${applicationPeriod.id}/intervjuer/${matching.applicationGroupId}`,
            webOrigin
          ).toString()
          const applicantCountLabel = formatApplicantCountLabel(matching.totalApplicants)
          const unmatchedCountLabel = formatApplicantCountLabel(matching.unmatchedApplicants.length)

          try {
            await emailService.send({
              to: [group.email],
              subject: formatEmailSubject(`Intervjuene for ${groupName} er klare`),
              definition: emails.COMMITTEE_APPLICATION_INTERVIEWS,
              data: {
                groupName,
                periodName: applicationPeriod.name,
                applicantCountLabel,
                unmatchedCountLabel,
                hasUnmatchedApplicants: matching.unmatchedApplicants.length > 0,
                hasMatchedInterviews: matching.matchedInterviews.length > 0,
                interviewsUrl,
                interviews: matching.matchedInterviews
                  .toSorted((first, second) => compareAsc(first.startsAt, second.startsAt))
                  .map((interview) => ({
                    ...getApplicantContact(interview),
                    startsAt: interview.startsAt.toISOString(),
                    locationName: interview.locationName,
                    locationUrl: interview.locationUrl,
                  })),
                unmatchedApplicants: matching.unmatchedApplicants.map(getApplicantContact),
              },
            })
          } catch (error) {
            logger.error("Failed to send published interview email to Group(ID=%s)", group.slug, error)
          }
        })
      )
    },

    async prepareInterviewPublication(handle, applicationPeriodId) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      if (applicationPeriod.interviewsPublishedAt !== null) {
        return null
      }

      const interviews = await repository.findManyInterviewsByPeriodId(handle, applicationPeriodId)

      if (interviews.length === 0) {
        throw new IllegalStateError("There are no interviews to publish")
      }

      const proposal = await this.generateInterviews(handle, applicationPeriodId)
      const draft = proposal.previousInterviews.map((interview) => {
        if (interview.interviewBlockId === null) {
          throw new FailedPreconditionError("Draft interviews must have an interview block")
        }

        return { ...interview, interviewBlockId: interview.interviewBlockId }
      })
      const draftScore = getInterviewScheduleScore(proposal.input, draft)
      const optimalScore = getInterviewScheduleScore(proposal.input, proposal.interviews)
      const tolerance = COMMITTEE_APPLICATION_INTERVIEW_PREFERENCE_TOLERANCE
      const isDraftCurrent =
        proposal.previousInterviews.length > 0 &&
        proposal.previousInterviews.every((interview) => interview.startsAt >= proposal.input.publicationReferenceTime)
      const isDraftOptimal =
        draftScore.interviewCount === optimalScore.interviewCount &&
        draftScore.applicantCount === optimalScore.applicantCount &&
        draftScore.shortNoticePenalty <= optimalScore.shortNoticePenalty + tolerance &&
        draftScore.clusteringPenalty <= optimalScore.clusteringPenalty + tolerance &&
        draftScore.committeeSpanMilliseconds <= optimalScore.committeeSpanMilliseconds

      if (!isDraftCurrent || !isDraftOptimal) {
        throw new FailedPreconditionError(
          "The draft schedule is no longer optimal for publication. Generate and review a fresh draft."
        )
      }

      return {
        ...proposal,
        interviews: draft,
        publicationTime: proposal.input.publicationReferenceTime,
      }
    },

    async revertInterviewPublicationAndMatching(handle, applicationPeriodId) {
      await this.getPeriodById(handle, applicationPeriodId)

      await repository.deleteInterviewsByPeriodId(handle, applicationPeriodId)

      await repository.clearPublishedApplicationLists(handle, applicationPeriodId)

      return repository.setInterviewsPublishedAt(handle, applicationPeriodId, null)
    },
  }
}
