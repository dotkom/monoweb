import type { DBHandle, Prisma } from "@dotkomonline/db"
import type {
  ApplicationFixture,
  AttendeeFixture,
  AvailabilityFixture,
  GroupSelectionFixture,
  InterviewFixture,
} from "@dotkomonline/db/fixtures/committee-application"
import { userId } from "@dotkomonline/db/fixtures/user"
import type { CommitteeApplicationPeriodConfiguration } from "../../modules/committee-application/committee-application"
import type { CommitteeApplicationRepository } from "../../modules/committee-application/committee-application-repository"

export const DEFAULT_ORGANIZER_IDS = [userId("berta"), userId("anders")]

type PeriodFixture = CommitteeApplicationPeriodConfiguration & {
  id: string
  interviewsPublishedAt: Date | null
}

type GroupFixture = Prisma.CommitteeApplicationGroupCreateManyInput & { id: string }

export async function writeApplicationFixtures(
  handle: DBHandle,
  repository: CommitteeApplicationRepository,
  fixtures: {
    applicationPeriod: PeriodFixture
    applications: ApplicationFixture[]
    groupSelections: GroupSelectionFixture[]
    availabilityBlocks: AvailabilityFixture[]
    groups: GroupFixture[]
    interviews: InterviewFixture[]
    interviewBlocks: Prisma.CommitteeApplicationInterviewBlockCreateManyInput[]
    interviewAttendees?: AttendeeFixture[]
  }
) {
  const period = fixtures.applicationPeriod

  await repository.createPeriod(handle, period, DEFAULT_ORGANIZER_IDS)

  await handle.committeeApplicationGroup.createMany({
    data: fixtures.groups,
  })

  const selectionsByApplication = Map.groupBy(fixtures.groupSelections, (selection) => selection.applicationId)
  const availabilityByApplication = Map.groupBy(fixtures.availabilityBlocks, (block) => block.applicationId)

  for (const application of fixtures.applications) {
    const submission = {
      userId: application.userId,
      aboutMe: application.aboutMe,
      studyYear: application.studyYear ?? null,
      submittedAt: application.createdAt,
      editedAt: application.updatedAt,
      groupSelections: selectionsByApplication.get(application.id) ?? [],
      availabilityBlocks: availabilityByApplication.get(application.id) ?? [],
    }

    await repository.createApplication(handle, period.id, submission, application.id)
  }

  await handle.committeeApplicationInterviewBlock.createMany({
    data: fixtures.interviewBlocks,
  })

  for (const interview of fixtures.interviews) {
    await repository.createInterview(handle, interview)
  }

  for (const attendee of fixtures.interviewAttendees ?? []) {
    await repository.addInterviewAttendee(handle, attendee.groupSelectionId, attendee.userId)
  }

  if (period.interviewsPublishedAt !== null) {
    await repository.setInterviewsPublishedAt(handle, period.id, period.interviewsPublishedAt)
  }
}
