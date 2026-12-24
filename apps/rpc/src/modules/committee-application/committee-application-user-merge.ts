import type { DBHandle } from "@dotkomonline/db"
import type { UserId } from "../user/user"
import type { CommitteeApplicationPeriod } from "./committee-application"
import type { CommitteeApplicationRepository } from "./committee-application-repository"

async function mergeApplications(
  handle: DBHandle,
  repository: CommitteeApplicationRepository,
  period: CommitteeApplicationPeriod,
  fromUserId: UserId,
  toUserId: UserId
) {
  const application = await repository.findWithInterviewsByPeriodIdAndUserId(handle, period.id, fromUserId)

  if (application === null) {
    return
  }

  const existingApplication = await repository.findWithInterviewsByPeriodIdAndUserId(handle, period.id, toUserId)

  if (existingApplication === null) {
    await repository.updateApplicant(handle, application, toUserId)

    return
  }

  await repository.delete(handle, application.id)

  if (period.interviewsPublishedAt === null) {
    return
  }

  const lists = []

  for (const { applicationGroupId } of application.groupSelections) {
    const publishedIds = await repository.findPublishedApplicationIdsByGroupId(handle, applicationGroupId)
    const applicationIds = publishedIds.filter((id) => id !== application.id)

    lists.push({
      applicationGroupId,
      applicationIds,
    })
  }

  await repository.updatePublishedApplicationLists(handle, period.id, lists)
}

export async function reassignCommitteeApplications(
  handle: DBHandle,
  repository: CommitteeApplicationRepository,
  fromUserId: UserId,
  toUserId: UserId
) {
  if (fromUserId === toUserId) {
    return
  }

  const organizedPeriods = await repository.findManyPeriodsByOrganizerId(handle, fromUserId)

  for (const period of organizedPeriods) {
    const organizers = period.organizerIds.map((id) => (id === fromUserId ? toUserId : id))
    const organizerIds = [...new Set(organizers)]

    await repository.updatePeriod(handle, period.id, {}, organizerIds)
  }

  const periods = await repository.findManyPeriodsWithApplications(handle)

  for (const period of periods) {
    await mergeApplications(handle, repository, period, fromUserId, toUserId)
  }
}
