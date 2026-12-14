import { type DBHandle, Prisma } from "@dotkomonline/db"
import { getCurrentUTC, type Pageable } from "@dotkomonline/utils"
import { addMinutes, compareAsc, differenceInMinutes, isAfter, isBefore, isEqual } from "date-fns"
import {
  AlreadyExistsError,
  FailedPreconditionError,
  IllegalStateError,
  InvalidArgumentError,
  NotFoundError,
} from "../../error"
import type { UserRepository } from "../user/user-repository"
import { parseOrReport } from "../../invariant"
import { type GroupId, createGroupPageUrl, getGroupDisplayName } from "../group/group"
import type { UserId } from "../user/user"
import { hasValidMazemapRoom } from "../mazemap/mazemap"
import {
  type CommitteeApplication,
  type CommitteeApplicationId,
  type CommitteeApplicationSubmit,
  CommitteeApplicationSubmitSchema,
  type CommitteeApplicationUpdate,
  CommitteeApplicationUpdateSchema,
  type CommitteeApplicationPeriod,
  type CommitteeApplicationPeriodId,
  type CommitteeApplicationPeriodTarget,
  type CommitteeApplicationPeriodCreate,
  CommitteeApplicationPeriodCreateSchema,
  type CommitteeApplicationPeriodUpdate,
  CommitteeApplicationPeriodUpdateSchema,
  CommitteeApplicationPeriodConfigurationSchema,
  type CommitteeApplicationGroup,
  type CommitteeApplicationGroupId,
  PublishedGroupMatchingSchema,
  type PublishedGroupMatching,
  type CommitteeApplicationGroupConfiguration,
  type CommitteeApplicationGroupStatus,
  type CommitteeApplicationGroupSelectionId,
  type CommitteeApplicationInterviewBlock,
  type CommitteeApplicationInterviewBlocksSet,
  CommitteeApplicationInterviewBlocksSetSchema,
  type CommitteeApplicationInterview,
  type CommitteeApplicationInterviewId,
  type CommitteeApplicationInterviewPlacement,
  CommitteeApplicationInterviewPlacementSchema,
  type CommitteeApplicationInterviewAttendee,
  CommitteeApplicationOpenPeriodSchema,
  CommitteeApplicationGroupMatchingSchema,
  CommitteeApplicationApplicantViewSchema,
  CommitteeApplicationApplicantDetailsSchema,
  type CommitteeApplicationOpenPeriod,
  type CommitteeApplicationApplicantView,
  type CommitteeApplicationApplicantDetails,
  type CommitteeApplicationInterviewSchedule,
  type CommitteeApplicationInterviewAssignment,
  COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS,
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES,
  COMMITTEE_APPLICATION_APPLICANT_BUFFER_MINUTES,
  getInterviewDays,
  isInterviewAvailabilityValid,
} from "./committee-application"
import {
  COMMITTEE_APPLICATION_INTERVIEW_PREFERENCE_TOLERANCE,
  type CommitteeApplicationInterviewMatcher,
  type CommitteeApplicationInterviewMatchingInput,
  getInterviewScheduleScore,
} from "./matcher/committee-application-interview-matching"
import type { CommitteeApplicationRepository } from "./committee-application-repository"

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
    data: CommitteeApplicationPeriodUpdate,
    organizerId?: UserId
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
  isApplicationPublishedToGroup(handle: DBHandle, applicationId: string, applicationGroupId: string): Promise<boolean>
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
  setInterviewAttendance(
    handle: DBHandle,
    applicationId: CommitteeApplicationId,
    applicationGroupId: CommitteeApplicationGroupId,
    userId: UserId,
    isAttending: boolean
  ): Promise<void>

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
  rescheduleInterview(
    handle: DBHandle,
    interviewId: CommitteeApplicationInterviewId,
    data: CommitteeApplicationInterviewPlacement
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
  revertInterviewPublicationAndMatching(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId
  ): Promise<CommitteeApplicationPeriod>
}

function toInterviewAttendees(
  attendees: { userId: string; user: { name: string | null; imageUrl: string | null } }[]
): CommitteeApplicationInterviewAttendee[] {
  return attendees.map((attendee) => {
    return {
      userId: attendee.userId,
      name: attendee.user.name ?? "Ukjent bruker",
      imageUrl: attendee.user.imageUrl,
    }
  })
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

function validateInterviewAssignment(
  applicationPeriod: CommitteeApplicationPeriod,
  input: CommitteeApplicationInterviewMatchingInput,
  assignment: CommitteeApplicationInterviewAssignment,
  interviews: CommitteeApplicationInterviewAssignment[]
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
      existingBlock?.applicationGroupId === interviewBlock.applicationGroupId &&
      existingBlock.locationName === interviewBlock.locationName &&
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

export function getCommitteeApplicationService(
  repository: CommitteeApplicationRepository,
  userRepository: UserRepository,
  interviewMatcher?: CommitteeApplicationInterviewMatcher
): CommitteeApplicationService {
  async function getOrganizerIds(handle: DBHandle, organizerId: string, otherOrganizerId: string | null | undefined) {
    if (otherOrganizerId == null) {
      return [organizerId]
    }

    if (organizerId === otherOrganizerId) {
      throw new InvalidArgumentError("Choose a second person to organize the period")
    }

    const otherOrganizer = await userRepository.findById(handle, otherOrganizerId)

    if (otherOrganizer === null) {
      throw new InvalidArgumentError("The other organizer must be an existing user")
    }

    return [organizerId, otherOrganizerId]
  }

  async function setPeriodGroups(
    handle: DBHandle,
    applicationPeriodId: CommitteeApplicationPeriodId,
    groups: CommitteeApplicationGroupConfiguration[],
    existingGroups: CommitteeApplicationGroup[]
  ) {
    validateGroupConfigurations(groups)

    for (const existingGroup of existingGroups) {
      const incomingGroup = groups.find((candidate) => candidate.groupId === existingGroup.groupId)
      const isGroupRemovedOrPolicyChanged = incomingGroup === undefined || incomingGroup.type !== existingGroup.type

      if (isGroupRemovedOrPolicyChanged) {
        const selectionCount = await repository.countGroupSelections(handle, existingGroup.id)

        if (selectionCount > 0) {
          throw new FailedPreconditionError("Groups with applicants cannot be removed or change selection policy")
        }
      }
    }

    const removedGroupIds = existingGroups
      .filter((existingGroup) => !groups.some((group) => group.groupId === existingGroup.groupId))
      .map((group) => group.id)

    if (removedGroupIds.length > 0) {
      await repository.deleteGroups(handle, removedGroupIds)
    }

    for (const group of groups) {
      const existingGroup = existingGroups.find((candidate) => candidate.groupId === group.groupId)

      if (existingGroup !== undefined) {
        await repository.updateGroup(handle, existingGroup.id, group)
      }
    }

    const addedGroups = groups.filter(
      (group) => !existingGroups.some((existingGroup) => existingGroup.groupId === group.groupId)
    )

    if (addedGroups.length > 0) {
      await repository.createGroups(handle, applicationPeriodId, addedGroups)
    }
  }

  async function getMatchingInput(handle: DBHandle, applicationPeriodId: CommitteeApplicationPeriodId) {
    const input = await repository.findInterviewMatchingInput(handle, applicationPeriodId)

    if (input === null) {
      throw new NotFoundError(`CommitteeApplicationPeriod(ID=${applicationPeriodId}) not found`)
    }

    return input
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
    async createPeriod(handle, data, creatorId) {
      const configuration = CommitteeApplicationPeriodCreateSchema.parse(data)

      validatePeriodConfiguration(configuration.applicationPeriod)

      validateGroupConfigurations(configuration.groups)

      const organizerIds = await getOrganizerIds(handle, creatorId, configuration.otherOrganizerId)

      const applicationPeriod = await repository.createPeriod(handle, configuration.applicationPeriod, organizerIds)

      await repository.createGroups(handle, applicationPeriod.id, configuration.groups)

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

    async updatePeriod(handle, applicationPeriodId, data, organizerId) {
      const configuration = CommitteeApplicationPeriodUpdateSchema.parse(data)

      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      const isAppointmentChange =
        configuration.otherOrganizerId !== undefined &&
        Object.keys(configuration.applicationPeriod).length === 0 &&
        configuration.groups === undefined

      if (!isAppointmentChange) {
        requireUnpublishedSchedule(applicationPeriod)
      }

      const updatedConfiguration = CommitteeApplicationPeriodConfigurationSchema.parse({
        ...applicationPeriod,
        ...configuration.applicationPeriod,
      })

      validatePeriodConfiguration(updatedConfiguration)

      let organizerIds = applicationPeriod.organizerIds

      if (configuration.otherOrganizerId !== undefined) {
        if (organizerId === undefined) {
          throw new InvalidArgumentError("An organizer ID is required to replace the other organizer")
        }

        organizerIds = await getOrganizerIds(handle, organizerId, configuration.otherOrganizerId)
      }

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

      const isGroupConfigurationChanged =
        configuration.groups !== undefined &&
        (configuration.groups.length !== existingGroups.length ||
          configuration.groups.some((group) => {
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
        await repository.replaceInterviews(handle, applicationPeriodId, [])
      }

      if (configuration.groups !== undefined && isGroupConfigurationChanged) {
        await setPeriodGroups(handle, applicationPeriodId, configuration.groups, existingGroups)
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
      const applicationGroup = await repository.findApplicationGroupById(handle, applicationGroupId)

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
        return await repository.submitApplication(handle, userId, submission)
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new AlreadyExistsError("Du har allerede sendt inn en søknad til dette opptaket.")
        }

        throw error
      }
    },

    async findManyApplicationsByPeriodId(handle, applicationPeriodId, page) {
      await this.getPeriodById(handle, applicationPeriodId)

      return repository.findManyApplicationsByPeriodId(handle, applicationPeriodId, page)
    },

    async findApplicantView(handle, userId, applicationPeriodId) {
      const application = await repository.findApplicantView(handle, userId, applicationPeriodId)

      if (application === null || application.userId !== userId) {
        return null
      }

      if (applicationPeriodId !== undefined && application.applicationPeriodId !== applicationPeriodId) {
        return null
      }

      const groups = application.groupSelections.map((selection) => {
        let interview = null

        if (application.applicationPeriod.interviewsPublishedAt !== null && selection.interview !== null) {
          interview = {
            ...selection.interview,
            locationName: selection.interview.interviewBlock.locationName,
            locationUrl: selection.interview.interviewBlock.locationUrl,
          }
        }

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
      const application = await repository.findApplicationById(handle, applicationId)

      if (application === null) {
        throw new NotFoundError(`CommitteeApplication(ID=${applicationId}) not found`)
      }

      return application
    },

    async isApplicationPublishedToGroup(handle, applicationId, applicationGroupId) {
      return repository.isApplicationPublishedToGroup(handle, applicationId, applicationGroupId)
    },

    async getApplicantDetailsById(handle, applicationId) {
      const application = await repository.findApplicantDetailsById(handle, applicationId)

      if (application === null) {
        throw new NotFoundError(`CommitteeApplication(ID=${applicationId}) not found`)
      }

      const groupSelections = application.groupSelections.map((selection) => {
        return {
          applicationGroupId: selection.applicationGroup.id,
          groupId: selection.applicationGroup.groupId,
          rank: selection.rank,
          interview:
            selection.interview === null
              ? null
              : {
                  ...selection.interview,
                  locationName: selection.interview.interviewBlock.locationName,
                  locationUrl: selection.interview.interviewBlock.locationUrl,
                  attendees: toInterviewAttendees(selection.interviewAttendees),
                },
        }
      })

      const applicantDetails = {
        applicationId: application.id,
        name: application.user.name ?? "Ukjent søker",
        email: application.user.email,
        phone: application.user.phone,
        studyYear: application.studyYear,
        aboutMe: application.aboutMe,
        createdAt: application.createdAt,
        availability: application.availabilityBlocks,
        groupSelections,
      }

      return parseOrReport(CommitteeApplicationApplicantDetailsSchema, applicantDetails, { isSensitive: true })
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

      return repository.updateApplication(handle, applicationId, application.applicationPeriodId, update)
    },

    async setInterviewAttendance(handle, applicationId, applicationGroupId, userId, isAttending) {
      const selection = await repository.findGroupSelection(handle, applicationId, applicationGroupId)

      if (selection === null) {
        throw new NotFoundError("This application is unavailable to this committee")
      }

      if (isAttending) {
        await repository.addInterviewAttendee(handle, selection.id, userId)
      } else {
        await repository.removeInterviewAttendee(handle, selection.id, userId)
      }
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

      await repository.replaceInterviews(handle, applicationPeriod.id, [])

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

      const selection = await repository.findGroupSelectionById(handle, groupSelectionId)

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

    async rescheduleInterview(handle, interviewId, data) {
      const placement = CommitteeApplicationInterviewPlacementSchema.parse(data)

      const interview = await this.getInterviewById(handle, interviewId)

      const selection = await repository.findGroupSelectionById(handle, interview.groupSelectionId)

      if (selection === null) {
        throw new NotFoundError("The interview's selection was not found")
      }

      const applicationPeriod = await this.getPeriodById(handle, selection.applicationPeriodId)

      const assignment = {
        ...interview,
        ...placement,
      }

      const interviews = await repository.findManyInterviewsByPeriodId(handle, selection.applicationPeriodId)

      const matchingInput = await getMatchingInput(handle, selection.applicationPeriodId)

      const otherInterviews = interviews.filter((candidate) => candidate.id !== interviewId)

      validateInterviewAssignment(applicationPeriod, matchingInput, assignment, otherInterviews)

      return repository.updateInterview(handle, interviewId, {
        startsAt: assignment.startsAt,
        endsAt: assignment.endsAt,
        interviewBlockId: assignment.interviewBlockId,
        applicationGroupId: interview.applicationGroupId,
        groupSelectionId: interview.groupSelectionId,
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
      await repository.replaceInterviews(handle, applicationPeriodId, proposal.interviews)

      return this.getInterviewSchedule(handle, applicationPeriodId)
    },

    async clearInterviews(handle, applicationPeriodId) {
      const applicationPeriod = await this.getPeriodById(handle, applicationPeriodId)

      requireUnpublishedSchedule(applicationPeriod)

      await repository.replaceInterviews(handle, applicationPeriodId, [])
    },

    async findPublishedGroupMatchings(handle, applicationPeriodId, groupIds) {
      const applicationGroupIds = await repository.findApplicationGroupIdsWithPublishedInterviews(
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

      const applicationGroups = await repository.findManyGroupMatchingsByPeriodId(
        handle,
        applicationPeriodId,
        applicationGroupIds
      )

      const groupMatchings = applicationGroups.map((applicationGroup) => {
        const matchedInterviews = []
        const unmatchedApplicants = []

        for (const selection of applicationGroup.groupSelections) {
          const applicant = {
            groupSelectionId: selection.id,
            applicationId: selection.applicationId,
            name: selection.application.user.name ?? "Ukjent søker",
            email: selection.application.user.email,
            phone: selection.application.user.phone,
            rank: selection.rank,
            availability: selection.application.availabilityBlocks,
          }

          if (selection.interview === null) {
            unmatchedApplicants.push(applicant)
          } else {
            matchedInterviews.push({
              ...selection.interview,
              ...applicant,
              locationName: selection.interview.interviewBlock.locationName,
              locationUrl: selection.interview.interviewBlock.locationUrl,
              attendees: toInterviewAttendees(selection.interviewAttendees),
            })
          }
        }

        return {
          applicationGroupId: applicationGroup.id,
          groupId: applicationGroup.groupId,
          totalApplicants: applicationGroup.groupSelections.length,
          matchedApplicants: matchedInterviews.length,
          matchedInterviews,
          unmatchedApplicants,
        }
      })

      const groups = parseOrReport(CommitteeApplicationGroupMatchingSchema.array(), groupMatchings, {
        isSensitive: true,
      })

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

      return repository.setInterviewsPublishedAt(handle, applicationPeriodId, proposal.publicationTime)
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
      const draftScore = getInterviewScheduleScore(proposal.input, proposal.previousInterviews)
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
        interviews: proposal.previousInterviews,
        publicationTime: proposal.input.publicationReferenceTime,
      }
    },

    async revertInterviewPublicationAndMatching(handle, applicationPeriodId) {
      await this.getPeriodById(handle, applicationPeriodId)

      await repository.replaceInterviews(handle, applicationPeriodId, [])

      return repository.setInterviewsPublishedAt(handle, applicationPeriodId, null)
    },
  }
}
