import type { DBHandle } from "@dotkomonline/db"
import { compareAsc } from "date-fns"
import { parseOrReport } from "../../invariant"
import type { UserId } from "../user/user"
import type { CommitteeApplicationGroupDetails } from "./committee-application-period-repository"
import {
  CommitteeApplicationApplicantDetailsSchema,
  CommitteeApplicationGroupMatchingSchema,
  type CommitteeApplicationGroupMatching,
  type CommitteeApplicationApplicantDetails,
  type CommitteeApplication,
  type CommitteeApplicationGroupId,
  type CommitteeApplicationInterview,
  type CommitteeApplicationInterviewBlock,
  type CommitteeApplicationPeriodId,
  type CommitteeApplicationId,
} from "./committee-application"
import type {
  CommitteeApplicationRepository,
  CommitteeApplicationWithInterviews,
} from "./committee-application-repository"

export function orderApplicationChoices<T extends CommitteeApplication>(application: T): T {
  const groupSelections = application.groupSelections.toSorted((first, second) => {
    if (first.rank === second.rank) {
      return first.id.localeCompare(second.id)
    }

    return (first.rank ?? Infinity) - (second.rank ?? Infinity)
  })
  const availabilityBlocks = application.availabilityBlocks.toSorted((first, second) =>
    compareAsc(first.startsAt, second.startsAt)
  )

  return {
    ...application,
    groupSelections,
    availabilityBlocks,
  }
}

function requireById<T>(items: Map<string, T>, id: string) {
  const item = items.get(id)

  if (item === undefined) {
    throw new Error("A committee application references a missing item")
  }

  return item
}

export function getInterviewLocation(
  interview: CommitteeApplicationInterview,
  blocksById: Map<string, CommitteeApplicationInterviewBlock>
) {
  if (interview.roomOverride !== undefined) {
    return { locationName: interview.roomOverride, locationUrl: interview.roomOverrideUrl ?? null }
  }

  if (interview.interviewBlockId === null) {
    throw new Error("An interview without a block needs a room")
  }

  const block = requireById(blocksById, interview.interviewBlockId)

  return { locationName: block.locationName, locationUrl: block.locationUrl }
}

function attachInterviewDetails(
  applications: CommitteeApplicationWithInterviews[],
  groups: CommitteeApplicationGroupDetails[]
) {
  const groupsById = new Map(groups.map((group) => [group.id, group]))
  const interviewBlocks = groups.flatMap((group) => group.interviewBlocks)
  const blocksById = new Map(interviewBlocks.map((block) => [block.id, block]))

  return applications.map(orderApplicationChoices).map((application) => {
    const groupSelections = application.groupSelections.map((selection) => {
      const applicationGroup = requireById(groupsById, selection.applicationGroupId)
      const interview =
        selection.interview === null
          ? null
          : {
              ...selection.interview,
              ...getInterviewLocation(selection.interview, blocksById),
            }

      return { ...selection, applicationGroup, interview }
    })

    return { ...application, groupSelections }
  })
}

export async function findLatestApplicationForApplicant(
  handle: DBHandle,
  repository: CommitteeApplicationRepository,
  userId: UserId,
  applicationPeriodId?: CommitteeApplicationPeriodId
) {
  const periods = await repository.findManyPeriodsWithApplications(handle, applicationPeriodId)

  for (const applicationPeriod of periods) {
    if (applicationPeriod.isDraft) {
      continue
    }

    if (applicationPeriodId !== undefined && applicationPeriod.id !== applicationPeriodId) {
      continue
    }

    const application = await repository.findWithInterviewsByPeriodIdAndUserId(handle, applicationPeriod.id, userId)

    if (application === null) {
      continue
    }

    if (application.userId !== userId || application.applicationPeriodId !== applicationPeriod.id) {
      return null
    }

    const groups = await repository.findManyGroupsWithDetailsByPeriodId(handle, applicationPeriod.id)
    const [details] = attachInterviewDetails([application], groups)

    return { ...details, applicationPeriod }
  }

  return null
}

async function getReviewerApplications(
  handle: DBHandle,
  repository: CommitteeApplicationRepository,
  applicationPeriodId: CommitteeApplicationPeriodId,
  applications: CommitteeApplicationWithInterviews[]
) {
  const applicantIds = applications.map((application) => application.userId)

  const [users, groups] = await Promise.all([
    repository.findManyUsersByIds(handle, applicantIds),
    repository.findManyGroupsWithDetailsByPeriodId(handle, applicationPeriodId),
  ])
  const usersById = new Map(users.map((user) => [user.id, user]))
  const details = attachInterviewDetails(applications, groups).map((application) => {
    const user = requireById(usersById, application.userId)

    return {
      ...application,
      user,
    }
  })

  return { applications: details, groups }
}

export async function getApplicantDetails(
  handle: DBHandle,
  repository: CommitteeApplicationRepository,
  stored: CommitteeApplicationWithInterviews
): Promise<CommitteeApplicationApplicantDetails> {
  const { applications } = await getReviewerApplications(handle, repository, stored.applicationPeriodId, [stored])
  const [application] = applications
  const groupSelections = application.groupSelections.map((selection) => {
    return {
      groupSelectionId: selection.id,
      applicationGroupId: selection.applicationGroup.id,
      groupId: selection.applicationGroup.groupId,
      rank: selection.rank,
      interview: selection.interview,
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
    groupSelections,
  }

  return parseOrReport(CommitteeApplicationApplicantDetailsSchema, applicantDetails, { isSensitive: true })
}

export async function getGroupMatchings(
  handle: DBHandle,
  repository: CommitteeApplicationRepository,
  applicationPeriodId: CommitteeApplicationPeriodId,
  applicationGroupIds?: CommitteeApplicationGroupId[]
): Promise<CommitteeApplicationGroupMatching[]> {
  const publishedByGroup = new Map<CommitteeApplicationGroupId, Set<CommitteeApplicationId>>()
  let applicationIds: CommitteeApplicationId[] | undefined

  if (applicationGroupIds !== undefined) {
    const lists = await Promise.all(
      applicationGroupIds.map((id) => repository.findPublishedApplicationIdsByGroupId(handle, id))
    )

    for (const [index, id] of applicationGroupIds.entries()) {
      publishedByGroup.set(id, new Set(lists[index]))
    }

    applicationIds = [...new Set(lists.flat())]
  }

  const rows = await repository.findManyWithInterviewsByPeriodId(handle, applicationPeriodId, applicationIds)
  const { applications, groups } = await getReviewerApplications(handle, repository, applicationPeriodId, rows)

  const selections = applications.flatMap((application) =>
    application.groupSelections.map((selection) => ({
      ...selection,
      application,
    }))
  )
  const selectionsByGroup = Map.groupBy(selections, (selection) => selection.applicationGroupId)
  const visibleGroups = groups.filter((group) => applicationGroupIds === undefined || publishedByGroup.has(group.id))

  const groupMatchings = visibleGroups.map((group) => {
    const published = publishedByGroup.get(group.id)
    const groupSelections = selectionsByGroup.get(group.id) ?? []
    const matchedInterviews = []
    const unmatchedApplicants = []

    for (const selection of groupSelections) {
      if (published !== undefined && !published.has(selection.application.id)) {
        continue
      }

      const applicant = {
        groupSelectionId: selection.id,
        applicationId: selection.application.id,
        name: selection.application.user.name ?? "Ukjent søker",
        email: selection.application.user.email,
        phone: selection.application.user.phone,
        rank: selection.rank,
      }

      if (selection.interview === null) {
        unmatchedApplicants.push(applicant)
      } else {
        matchedInterviews.push({
          ...selection.interview,
          ...applicant,
          imageUrl: selection.application.user.imageUrl,
        })
      }
    }

    return {
      applicationGroupId: group.id,
      groupId: group.groupId,
      totalApplicants: matchedInterviews.length + unmatchedApplicants.length,
      matchedApplicants: matchedInterviews.length,
      matchedInterviews,
      unmatchedApplicants,
    }
  })

  return parseOrReport(CommitteeApplicationGroupMatchingSchema.array(), groupMatchings, {
    isSensitive: true,
  })
}
