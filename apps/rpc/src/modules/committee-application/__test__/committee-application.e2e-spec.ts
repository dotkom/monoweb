import { getUserRepository } from "../../user/user-repository"
import { getGroupRepository } from "../../group/group-repository"
import { randomUUID } from "node:crypto"
import { getCommitteeApplicationFixtures } from "@dotkomonline/db/fixtures/committee-application"
import { getGroupFixtures } from "@dotkomonline/db/fixtures/group"
import { getUserFixtures } from "@dotkomonline/db/fixtures/user"
import { faker } from "@faker-js/faker"
import { writeApplicationFixtures } from "../../../bin/fixtures/write-application-fixtures"
import { getLocalEncryptionKeyProvider } from "../../encryption/encryption-service"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { core, dbClient, TEST_ENCRYPTION_ROOT_KEY } from "../../../../vitest-integration.setup"
import type { ServiceLayer } from "../../core"
import { createTrpcContext } from "../../../trpc"
import { committeeApplicationRouter } from "../committee-application-router"
import { AlreadyExistsError, FailedPreconditionError, InvalidArgumentError, NotFoundError } from "../../../error"
import type { CommitteeApplicationSubmit } from "../committee-application"
import { getCommitteeApplicationRepository } from "../committee-application-repository"
import { getEmptyEmailService } from "../../email/email-service"
import { getCommitteeApplicationService } from "../committee-application-service"
import {
  type CommitteeApplicationInterviewMatcher,
  matchCommitteeApplicationInterviews,
} from "../matcher/committee-application-interview-matching"

const openTime = new Date("2026-10-06T12:00:00Z")
const closedTime = new Date("2026-10-11T23:00:00Z")
const interviewStartsAt = new Date("2026-10-12T09:00:00Z")
const interviewEndsAt = new Date("2026-10-12T09:30:00Z")
const keyProvider = getLocalEncryptionKeyProvider(TEST_ENCRYPTION_ROOT_KEY)
const repository = getCommitteeApplicationRepository(keyProvider)

const interviewMatcher: CommitteeApplicationInterviewMatcher = async (input) => {
  const selection = input.groupSelections[0]
  const block = input.interviewBlocks.find((candidate) => candidate.applicationGroupId === selection.applicationGroupId)

  if (block === undefined) {
    throw new Error("The fixture must include an interview block")
  }

  return {
    interviews: [
      {
        groupSelectionId: selection.id,
        applicationGroupId: selection.applicationGroupId,
        interviewBlockId: block.id,
        startsAt: interviewStartsAt,
        endsAt: interviewEndsAt,
      },
    ],
  }
}

const service = getCommitteeApplicationService(
  repository,
  getUserRepository(),
  getGroupRepository(),
  interviewMatcher,
  getEmptyEmailService(),
  "https://online.ntnu.no"
)

async function createApplicationFixture() {
  const applicationPeriod = await dbClient.$transaction(async (handle) => {
    return service.createPeriod(
      handle,
      {
        organizerIds: ["organizer", "other-organizer"],
        applicationPeriod: {
          name: "Autumn applications",
          isDraft: false,
          isAcceptingApplications: true,
          applicationsOpenAt: new Date("2026-10-01T12:00:00Z"),
          applicationsCloseAt: new Date("2026-10-11T20:00:00Z"),
          interviewsStartDate: new Date("2026-10-12"),
          interviewsEndDate: new Date("2026-10-15"),
          interviewsStartTime: "09:00",
          interviewsEndTime: "17:00",
        },
        groups: [
          {
            groupId: "dotkom",
            type: "EXCLUSIVE",
            interviewDuration: "MINUTES_30",
            representativeIds: ["interviewer"],
          },
          {
            groupId: "backlog",
            type: "ADDITIVE",
            interviewDuration: "MINUTES_30",
            representativeIds: ["organizer"],
          },
        ],
      },
      "organizer"
    )
  })

  const applicationGroups = await repository.findManyGroupsByPeriodId(dbClient, applicationPeriod.id)
  const exclusiveGroup = applicationGroups.find((group) => group.type === "EXCLUSIVE")

  if (exclusiveGroup === undefined) {
    throw new Error("The fixture must include an exclusive group")
  }

  for (const group of applicationGroups) {
    await dbClient.$transaction(async (handle) => {
      return service.setInterviewBlocks(handle, group.id, {
        interviewDuration: "MINUTES_30",
        interviewBlocks: [
          {
            id: randomUUID(),
            startsAt: new Date("2026-10-12T07:00:00Z"),
            endsAt: new Date("2026-10-12T15:00:00Z"),
            locationName: "Room 1",
            locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
          },
        ],
      })
    })
  }

  const submission: CommitteeApplicationSubmit = {
    applicationPeriodId: applicationPeriod.id,
    aboutMe: "I would like to join",
    studyYear: 2,
    groupSelections: applicationGroups.map((group) => {
      return {
        applicationGroupId: group.id,
        rank: group.type === "EXCLUSIVE" ? 1 : null,
      }
    }),
    interviewAvailability: [
      {
        startsAt: new Date("2026-10-12T07:00:00Z"),
        endsAt: new Date("2026-10-12T15:00:00Z"),
      },
    ],
  }

  const application = await dbClient.$transaction(async (handle) => {
    return service.submitApplication(handle, "applicant", submission)
  })

  return {
    applicationPeriod,
    applicationGroups,
    exclusiveGroup,
    application,
    submission,
  }
}

async function generateInterviewSchedule(applicationPeriodId: string) {
  const proposal = await service.generateInterviews(dbClient, applicationPeriodId)

  return dbClient.$transaction(async (handle) => {
    return service.saveGeneratedInterviews(handle, applicationPeriodId, proposal)
  })
}

async function publishInterviewSchedule(applicationPeriodId: string) {
  const proposal = await service.prepareInterviewPublication(dbClient, applicationPeriodId)

  return dbClient.$transaction(async (handle) => {
    return service.confirmInterviews(handle, applicationPeriodId, proposal)
  })
}

beforeEach(async () => {
  vi.useFakeTimers({
    toFake: ["Date"],
  })

  vi.setSystemTime(openTime)

  await dbClient.user.createMany({
    data: [
      { id: "organizer", username: "organizer" },
      { id: "other-organizer", username: "other-organizer" },
      {
        id: "applicant",
        username: "applicant",
        name: "Applicant",
        email: "applicant@example.com",
      },
      {
        id: "other-applicant",
        username: "other-applicant",
        name: null,
      },
      {
        id: "interviewer",
        username: "interviewer",
        name: "Interviewer",
      },
    ],
  })

  await dbClient.group.createMany({
    data: [
      { slug: "hs", abbreviation: "HS", description: "Hovedstyret", type: "COMMITTEE" },
      {
        slug: "dotkom",
        abbreviation: "Dotkom",
        description: "Developers",
        type: "COMMITTEE",
      },
      {
        slug: "backlog",
        abbreviation: "Backlog",
        description: "Other group",
        type: "ASSOCIATED",
      },
    ],
  })
  await dbClient.groupMembership.createMany({
    data: [
      { groupId: "hs", userId: "organizer", start: openTime },
      { groupId: "dotkom", userId: "interviewer", start: openTime },
      { groupId: "backlog", userId: "organizer", start: openTime },
    ],
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function applicationCaller(subject: string, affiliations: string[]) {
  const principal = {
    subject,
    affiliations: new Map(affiliations.map((group) => [group, new Set<never>()])),
    scopes: new Set<string>(),
  }
  const context = await createTrpcContext(
    principal,
    { prisma: dbClient, groupService: core.groupService, committeeApplicationService: service } as ServiceLayer,
    "test"
  )

  return committeeApplicationRouter.createCaller(context)
}

describe("committee application persistence", () => {
  it("releases matched and unmatched applicants to their committees until the schedule is unpublished", async () => {
    const { applicationPeriod, application, submission, exclusiveGroup } = await createApplicationFixture()
    const other = await dbClient.$transaction((handle) =>
      service.submitApplication(handle, "other-applicant", submission)
    )
    const dotkom = await applicationCaller("interviewer", ["dotkom"])
    const hsMember = await applicationCaller("unappointed", ["hs"])
    const periodInput = { applicationPeriodId: applicationPeriod.id }
    const detailsInput = { applicationId: application.id, applicationGroupId: exclusiveGroup.id }
    const organizer = await applicationCaller("organizer", ["hs"])
    const secondOrganizer = await applicationCaller("other-organizer", [])

    await expect(dotkom.findManyGroupMatchings(periodInput)).resolves.toEqual([])
    await expect(dotkom.getApplicantDetails(detailsInput)).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(hsMember.getApplicationById(detailsInput)).rejects.toMatchObject({ code: "FORBIDDEN" })
    const organizerApplication = await organizer.getApplicationById(detailsInput)
    const organizerDetails = await organizer.getApplicantDetails(detailsInput)

    expect(organizerApplication.userId).toBe("applicant")
    expect(organizerApplication).not.toHaveProperty("availabilityBlocks")
    expect(organizerDetails).not.toHaveProperty("availability")

    vi.setSystemTime(closedTime)
    await generateInterviewSchedule(applicationPeriod.id)
    await secondOrganizer.confirmInterviews(periodInput)

    const organizerMatchings = await organizer.findManyGroupMatchings(periodInput)
    const organizerApplicants = organizerMatchings.flatMap((group) => [
      ...group.matchedInterviews,
      ...group.unmatchedApplicants,
    ])

    expect(organizerApplicants).toHaveLength(application.groupSelections.length + other.groupSelections.length)

    for (const applicant of organizerApplicants) {
      expect(applicant).not.toHaveProperty("availability")
    }

    const [matching] = await dotkom.findManyGroupMatchings(periodInput)
    const applicants = [...matching.matchedInterviews, ...matching.unmatchedApplicants]

    expect(matching.groupId).toBe("dotkom")
    expect(matching.matchedApplicants).toBe(1)
    expect(matching.unmatchedApplicants.length).toBeGreaterThan(0)
    expect(applicants.map((applicant) => applicant.applicationId).sort()).toEqual([application.id, other.id].sort())
    expect(applicants.every((applicant) => !("availability" in applicant) && !("rank" in applicant))).toBe(true)
    const details = await dotkom.getApplicantDetails(detailsInput)
    expect(details.aboutMe).toBe(submission.aboutMe)
    expect(details.groupSelections.map((choice) => choice.groupId)).toEqual(["dotkom"])
    expect(details).not.toHaveProperty("alsoAppliedToDotdagene")

    await dbClient.groupMembership.updateMany({
      where: {
        groupId: "dotkom",
        userId: "interviewer",
      },
      data: {
        end: closedTime,
      },
    })
    await expect(dotkom.getApplicantDetails(detailsInput)).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(dotkom.findManyGroupMatchings(periodInput)).resolves.toEqual([])
    await dbClient.groupMembership.updateMany({
      where: {
        groupId: "dotkom",
        userId: "interviewer",
      },
      data: {
        end: null,
      },
    })
    await organizer.revertInterviewPublicationAndMatching(periodInput)
    await expect(dotkom.findManyGroupMatchings(periodInput)).resolves.toEqual([])
    await expect(dotkom.getApplicantDetails(detailsInput)).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  it("moves the application and organizer roles to the surviving account", async () => {
    const { applicationPeriod, application } = await createApplicationFixture()

    await dbClient.$transaction(async (handle) => {
      await service.reassignUser(handle, "applicant", "other-applicant")
      await service.reassignUser(handle, "organizer", "other-organizer")
    })

    const moved = await service.findApplicantView(dbClient, "other-applicant", applicationPeriod.id)
    const previous = await service.findApplicantView(dbClient, "applicant", applicationPeriod.id)
    const period = await service.getPeriodById(dbClient, applicationPeriod.id)

    expect(previous).toBeNull()
    expect(moved?.id).toBe(application.id)
    expect(period.organizerIds).toEqual(["other-organizer"])
  })

  it("keeps the survivor's application and removes the duplicate from published lists", async () => {
    const { applicationPeriod, application, submission, exclusiveGroup } = await createApplicationFixture()
    const survivor = await service.submitApplication(dbClient, "other-applicant", submission)

    vi.setSystemTime(closedTime)
    await generateInterviewSchedule(applicationPeriod.id)
    await publishInterviewSchedule(applicationPeriod.id)
    await dbClient.$transaction((handle) => service.reassignUser(handle, "applicant", "other-applicant"))

    await expect(service.getApplicationById(dbClient, application.id)).rejects.toThrow(NotFoundError)
    await expect(service.getApplicationById(dbClient, survivor.id)).resolves.toEqual(survivor)
    const published = await repository.findPublishedApplicationIdsByGroupId(dbClient, exclusiveGroup.id)

    expect(published).toEqual([survivor.id])
  })

  it("checks each committee's published list when a reviewer belongs to both committees", async () => {
    const { applicationPeriod, exclusiveGroup } = await createApplicationFixture()

    vi.setSystemTime(closedTime)
    await generateInterviewSchedule(applicationPeriod.id)
    await publishInterviewSchedule(applicationPeriod.id)
    await repository.updatePublishedApplicationLists(dbClient, applicationPeriod.id, [
      {
        applicationGroupId: exclusiveGroup.id,
        applicationIds: [],
      },
    ])

    const groups = await service.findPublishedGroupMatchings(dbClient, applicationPeriod.id, ["dotkom", "backlog"])
    const exclusive = groups.find((group) => group.groupId === "dotkom")
    const additive = groups.find((group) => group.groupId === "backlog")

    expect(exclusive?.totalApplicants).toBe(0)
    expect(additive?.totalApplicants).toBe(1)
  })

  it("preserves fixture identities and submission times when importing a published schedule", async () => {
    faker.seed(42)

    const users = getUserFixtures()
    const fixtures = getCommitteeApplicationFixtures(users, openTime)
    const period = { ...fixtures.applicationPeriod, interviewsPublishedAt: closedTime }
    const application = fixtures.applications[0]
    const selection = fixtures.groupSelections.find((choice) => choice.applicationId === application.id)
    const interview = fixtures.interviews.find((assignment) => assignment.groupSelectionId === selection?.id)

    if (selection === undefined || interview === undefined) {
      throw new Error("The fixture must contain a scheduled interview")
    }

    await dbClient.user.createMany({
      data: users,
    })
    await dbClient.group.createMany({
      data: getGroupFixtures(),
      skipDuplicates: true,
    })

    await dbClient.$transaction((handle) =>
      writeApplicationFixtures(handle, repository, {
        ...fixtures,
        applicationPeriod: period,
      })
    )

    const details = await repository.findWithInterviewsById(dbClient, application.id)
    const restoredSelection = details?.groupSelections.find((choice) => choice.id === selection.id)

    expect(details).toMatchObject(application)
    expect(restoredSelection?.interview).toMatchObject(interview)
    await expect(
      service.isApplicationPublishedToGroup(dbClient, application.id, selection.applicationGroupId)
    ).resolves.toBe(true)
  })

  it("creates a period only after its key is available and stores the key the service returned", async () => {
    const keyError = new Error("Key unavailable")
    const createEncryptedKey = vi.spyOn(keyProvider, "createEncryptedKey").mockRejectedValueOnce(keyError)

    await expect(createApplicationFixture()).rejects.toBe(keyError)
    await expect(dbClient.committeeApplicationPeriod.count()).resolves.toBe(0)

    const { applicationPeriod, application, submission } = await createApplicationFixture()
    const storedPeriod = await dbClient.committeeApplicationPeriod.findUniqueOrThrow({
      where: {
        id: applicationPeriod.id,
      },
      select: {
        encryptedKey: true,
      },
    })

    expect(createEncryptedKey).toHaveBeenCalledTimes(2)
    await expect(createEncryptedKey.mock.results[1].value).resolves.toBe(storedPeriod.encryptedKey)

    const restored = await service.getApplicationById(dbClient, application.id)

    expect(restored.aboutMe).toBe(submission.aboutMe)
  })

  it("stores encrypted submissions and checks the decrypted applicant before allowing an edit", async () => {
    const createEncryptedKey = vi.spyOn(keyProvider, "createEncryptedKey")
    const { application, submission, applicationPeriod } = await createApplicationFixture()
    const otherApplication = await dbClient.$transaction((handle) =>
      service.submitApplication(handle, "other-applicant", submission)
    )
    const storedApplication = await dbClient.committeeApplication.findUniqueOrThrow({
      where: {
        id: application.id,
      },
    })

    expect(storedApplication.encryptedSubmission).not.toContain(submission.aboutMe)
    expect(storedApplication).not.toHaveProperty("userId")
    expect(applicationPeriod).not.toHaveProperty("encryptedKey")

    await service.updatePeriod(dbClient, applicationPeriod.id, {
      applicationPeriod: {
        name: "Renamed period",
      },
    })

    await expect(service.getApplicationById(dbClient, application.id)).resolves.toEqual(application)

    const applicantView = await service.findApplicantView(dbClient, "applicant", applicationPeriod.id)
    const applicantDetails = await service.getApplicantDetailsById(dbClient, application.id)

    expect(applicantView?.aboutMe).toBe(submission.aboutMe)
    expect(applicantDetails.aboutMe).toBe(submission.aboutMe)

    await dbClient.committeeApplication.update({
      where: {
        id: otherApplication.id,
      },
      data: {
        encryptedSubmission: storedApplication.encryptedSubmission,
      },
    })

    await expect(
      service.updateApplication(dbClient, "other-applicant", otherApplication.id, submission)
    ).rejects.toThrow(NotFoundError)
    expect(createEncryptedKey).toHaveBeenCalledExactlyOnceWith(applicationPeriod.id)
  })

  it("stores local interview hours and checks partial updates against the stored hours", async () => {
    const { applicationPeriod } = await createApplicationFixture()

    await dbClient.$transaction(async (handle) => {
      return service.updatePeriod(handle, applicationPeriod.id, {
        applicationPeriod: {
          interviewsStartTime: "08:45",
        },
      })
    })

    const storedPeriod = await dbClient.committeeApplicationPeriod.findUniqueOrThrow({
      where: {
        id: applicationPeriod.id,
      },
    })

    expect(storedPeriod.interviewsStartTime).toEqual(new Date("1970-01-01T08:45:00Z"))

    await expect(
      dbClient.$transaction(async (handle) => {
        return service.updatePeriod(handle, applicationPeriod.id, {
          applicationPeriod: {
            interviewsEndTime: "08:45",
          },
        })
      })
    ).rejects.toThrow(InvalidArgumentError)

    await expect(service.findOpenPeriod(dbClient)).resolves.toMatchObject({
      interviewsStartTime: "08:45",
      interviewsEndTime: "17:00",
    })
  })

  it("removes and re-adds participating groups without changing retained groups or duplicating them", async () => {
    const fixture = await createApplicationFixture()
    const originalAdditiveGroup = fixture.applicationGroups.find((group) => group.type === "ADDITIVE")

    await dbClient.committeeApplication.delete({
      where: {
        id: fixture.application.id,
      },
    })

    await dbClient.$transaction(async (handle) => {
      return service.updatePeriod(handle, fixture.applicationPeriod.id, {
        applicationPeriod: {},
        groups: [fixture.exclusiveGroup],
      })
    })

    await dbClient.$transaction(async (handle) => {
      return service.updatePeriod(handle, fixture.applicationPeriod.id, {
        applicationPeriod: {},
        groups: [
          fixture.exclusiveGroup,
          {
            groupId: "backlog",
            type: "ADDITIVE",
            interviewDuration: "MINUTES_20",
            representativeIds: ["organizer"],
          },
        ],
      })
    })

    const statuses = await service.findManyGroupsByPeriodId(dbClient, fixture.applicationPeriod.id)
    const readdedGroup = statuses.find((group) => group.groupId === "backlog")

    expect(statuses).toHaveLength(2)
    expect(readdedGroup).toMatchObject({
      interviewDuration: "MINUTES_20",
      interviewBlockCount: 0,
      interviewBlocksUpdatedAt: null,
      interviewMinutes: 0,
      hasAllValidRooms: false,
    })
    expect(readdedGroup?.id).not.toBe(originalAdditiveGroup?.id)
    expect(statuses.find((group) => group.groupId === "dotkom")).toMatchObject({
      id: fixture.exclusiveGroup.id,
      interviewBlockCount: 1,
      interviewMinutes: 480,
      hasAllValidRooms: true,
    })
  })

  it("round-trips submissions and replaces selections and availability when editing", async () => {
    const submittedAt = new Date("2026-10-06T12:26:43.135Z")
    const editedAt = new Date("2026-10-06T14:07:35.797Z")
    vi.setSystemTime(submittedAt)
    const fixture = await createApplicationFixture()
    vi.setSystemTime(editedAt)
    const otherApplication = await dbClient.$transaction(async (handle) => {
      return service.submitApplication(handle, "other-applicant", fixture.submission)
    })

    const previousSelectionIds = fixture.application.groupSelections.map((selection) => selection.id)
    const updatedAvailability = {
      startsAt: new Date("2026-10-13T08:00:00Z"),
      endsAt: new Date("2026-10-13T10:00:00Z"),
    }

    const updated = await dbClient.$transaction(async (handle) => {
      return service.updateApplication(handle, "applicant", fixture.application.id, {
        aboutMe: "Updated motivation",
        studyYear: 3,
        groupSelections: [
          {
            applicationGroupId: fixture.exclusiveGroup.id,
            rank: 1,
          },
        ],
        interviewAvailability: [updatedAvailability],
      })
    })

    const stored = await dbClient.committeeApplication.findUniqueOrThrow({
      where: {
        id: fixture.application.id,
      },
    })
    expect(stored).toMatchObject({
      createdAt: submittedAt,
      updatedAt: editedAt,
    })
    expect(updated).toMatchObject({
      id: fixture.application.id,
      createdAt: submittedAt,
      updatedAt: editedAt,
      aboutMe: "Updated motivation",
      studyYear: 3,
      groupSelections: [
        {
          applicationGroupId: fixture.exclusiveGroup.id,
          rank: 1,
        },
      ],
      availabilityBlocks: [updatedAvailability],
    })

    const previousSelections = await dbClient.committeeApplicationGroupSelection.count({
      where: {
        id: {
          in: previousSelectionIds,
        },
      },
    })
    expect(previousSelections).toBe(0)
    expect(updated.availabilityBlocks).toEqual([updatedAvailability])

    await expect(service.getApplicationById(dbClient, otherApplication.id)).resolves.toEqual(otherApplication)

    await expect(service.getApplicationById(dbClient, updated.id)).resolves.toEqual(updated)
    await expect(
      service.findManyApplicationsByPeriodId(dbClient, fixture.applicationPeriod.id, { take: 20 })
    ).resolves.toEqual(expect.arrayContaining([updated, otherApplication]))
  })

  it("pages by exact submission time and breaks ties by application ID", async () => {
    const { applicationPeriod, application, submission } = await createApplicationFixture()

    vi.setSystemTime(new Date("2026-10-06T12:55:35.790Z"))

    const other = await service.submitApplication(dbClient, "other-applicant", submission)
    const third = await service.submitApplication(dbClient, "interviewer", submission)
    const [first, second] = [other, third].sort((left, right) => left.id.localeCompare(right.id))

    const latest = await service.findManyApplicationsByPeriodId(dbClient, applicationPeriod.id, { take: 2 })
    const next = await service.findManyApplicationsByPeriodId(dbClient, applicationPeriod.id, {
      cursor: first.id,
      take: 1,
    })
    const previous = await service.findManyApplicationsByPeriodId(dbClient, applicationPeriod.id, {
      cursor: application.id,
      take: -1,
    })
    const missing = await service.findManyApplicationsByPeriodId(dbClient, applicationPeriod.id, {
      cursor: "missing",
      take: 1,
    })

    expect(latest).toEqual([first, second])
    expect(next).toEqual([second])
    expect(previous).toEqual([second])
    expect(missing).toEqual([])
  })

  it("accepts one concurrent submission and reports the others as duplicates", async () => {
    const fixture = await createApplicationFixture()

    const attempts = await Promise.allSettled(
      Array.from({ length: 4 }, () => {
        return dbClient.$transaction(async (handle) => {
          return service.submitApplication(handle, "other-applicant", fixture.submission)
        })
      })
    )

    const successful = attempts.filter((attempt) => attempt.status === "fulfilled")
    const duplicates = attempts.filter((attempt) => attempt.status === "rejected")

    expect(successful).toHaveLength(1)
    expect(duplicates).toHaveLength(3)

    for (const duplicate of duplicates) {
      expect(duplicate.reason).toBeInstanceOf(AlreadyExistsError)
    }

    const persisted = await service.getApplicationById(dbClient, successful[0].value.id)

    expect(persisted.groupSelections).toHaveLength(2)
    expect(persisted.availabilityBlocks).toHaveLength(1)

    const applicationCount = await dbClient.committeeApplication.count({
      where: {
        applicationPeriodId: fixture.applicationPeriod.id,
      },
    })

    expect(applicationCount).toBe(2)
  })

  it("rejects a submission with selections from another period", async () => {
    const original = await createApplicationFixture()
    const other = await createApplicationFixture()

    const submission = dbClient.$transaction(async (handle) => {
      return service.submitApplication(handle, "other-applicant", {
        ...original.submission,
        applicationPeriodId: other.applicationPeriod.id,
      })
    })

    await expect(submission).rejects.toThrow(InvalidArgumentError)

    await expect(service.findApplicantView(dbClient, "other-applicant", other.applicationPeriod.id)).resolves.toBeNull()
    await expect(service.getApplicationById(dbClient, original.application.id)).resolves.toEqual(original.application)
  })

  it("filters open and applicant views by publication state and ownership", async () => {
    const fixture = await createApplicationFixture()

    await expect(service.findOpenPeriod(dbClient)).resolves.toMatchObject({
      id: fixture.applicationPeriod.id,
      groups: expect.arrayContaining([
        expect.objectContaining({
          id: fixture.exclusiveGroup.id,
          name: "Dotkom",
        }),
      ]),
    })

    await expect(
      service.findApplicantView(dbClient, "other-applicant", fixture.applicationPeriod.id)
    ).resolves.toBeNull()

    await dbClient.$transaction(async (handle) => {
      return service.updatePeriod(handle, fixture.applicationPeriod.id, {
        applicationPeriod: {
          isDraft: true,
        },
      })
    })

    await expect(service.findOpenPeriod(dbClient)).resolves.toBeNull()
    await expect(service.findApplicantView(dbClient, "applicant", fixture.applicationPeriod.id)).resolves.toBeNull()

    await dbClient.$transaction(async (handle) => {
      return service.updatePeriod(handle, fixture.applicationPeriod.id, {
        applicationPeriod: {
          isDraft: false,
          isAcceptingApplications: false,
        },
      })
    })

    await expect(service.findOpenPeriod(dbClient)).resolves.toBeNull()
    await expect(service.findApplicantView(dbClient, "applicant", fixture.applicationPeriod.id)).resolves.toMatchObject(
      {
        id: fixture.application.id,
      }
    )

    await expect(service.findManyPeriods(dbClient, { take: 20 })).resolves.toEqual([
      expect.objectContaining({
        id: fixture.applicationPeriod.id,
      }),
    ])
  })

  it("upserts block edits, removes obsolete blocks, and leaves other committees untouched", async () => {
    const fixture = await createApplicationFixture()
    const originalBlocks = await service.findManyInterviewBlocksByGroupId(dbClient, fixture.exclusiveGroup.id)
    const originalBlock = originalBlocks[0]
    const otherGroup = fixture.applicationGroups.find((group) => group.id !== fixture.exclusiveGroup.id)

    if (otherGroup === undefined) {
      throw new Error("The fixture must include another group")
    }

    const otherBlocks = await service.findManyInterviewBlocksByGroupId(dbClient, otherGroup.id)
    const replacementId = randomUUID()

    await dbClient.$transaction(async (handle) => {
      return service.setInterviewBlocks(handle, fixture.exclusiveGroup.id, {
        interviewDuration: "MINUTES_20",
        interviewBlocks: [
          {
            ...originalBlock,
            locationName: "Updated room",
          },
          {
            ...originalBlock,
            id: replacementId,
            locationName: "New room",
          },
        ],
      })
    })

    const updatedBlocks = await service.findManyInterviewBlocksByGroupId(dbClient, fixture.exclusiveGroup.id)

    expect(updatedBlocks).toHaveLength(2)
    expect(updatedBlocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: originalBlock.id, locationName: "Updated room" }),
        expect.objectContaining({ id: replacementId, locationName: "New room" }),
      ])
    )

    await dbClient.$transaction(async (handle) => {
      return service.setInterviewBlocks(handle, fixture.exclusiveGroup.id, {
        interviewDuration: "MINUTES_20",
        interviewBlocks: [updatedBlocks.find((block) => block.id === replacementId) ?? originalBlock],
      })
    })

    await expect(repository.findInterviewBlockById(dbClient, originalBlock.id)).resolves.toBeNull()
    await expect(service.findManyInterviewBlocksByGroupId(dbClient, otherGroup.id)).resolves.toEqual(otherBlocks)
    await expect(service.getApplicationGroupById(dbClient, fixture.exclusiveGroup.id)).resolves.toMatchObject({
      interviewDuration: "MINUTES_20",
    })
  })
})

describe("committee application interview lifecycle", () => {
  it("rejects an obsolete proposal after another draft was saved", async () => {
    const fixture = await createApplicationFixture()

    vi.setSystemTime(closedTime)

    const first = await service.generateInterviews(dbClient, fixture.applicationPeriod.id)
    const second = await service.generateInterviews(dbClient, fixture.applicationPeriod.id)

    await dbClient.$transaction(async (handle) => {
      return service.saveGeneratedInterviews(handle, fixture.applicationPeriod.id, first)
    })

    const saved = await repository.findManyInterviewsByPeriodId(dbClient, fixture.applicationPeriod.id)

    await expect(
      dbClient.$transaction(async (handle) => {
        return service.saveGeneratedInterviews(handle, fixture.applicationPeriod.id, second)
      })
    ).rejects.toThrow(FailedPreconditionError)

    await expect(repository.findManyInterviewsByPeriodId(dbClient, fixture.applicationPeriod.id)).resolves.toEqual(
      saved
    )
  })

  it("requires reviewing a fresh draft when delayed publication changes the optimal interview time", async () => {
    const fixture = await createApplicationFixture()
    const matchingService = getCommitteeApplicationService(
      repository,
      getUserRepository(),
      getGroupRepository(),
      matchCommitteeApplicationInterviews,
      getEmptyEmailService(),
      "https://online.ntnu.no"
    )

    await dbClient.$transaction(async (handle) => {
      await service.setInterviewBlocks(handle, fixture.exclusiveGroup.id, {
        interviewDuration: "MINUTES_30",
        interviewBlocks: [
          {
            id: randomUUID(),
            startsAt: new Date("2026-10-13T12:00:00Z"),
            endsAt: new Date("2026-10-13T12:30:00Z"),
            locationName: "Room",
            locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
          },
          {
            id: randomUUID(),
            startsAt: new Date("2026-10-13T14:00:00Z"),
            endsAt: new Date("2026-10-13T14:30:00Z"),
            locationName: "Room",
            locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
          },
        ],
      })
      await service.updateApplication(handle, "applicant", fixture.application.id, {
        ...fixture.submission,
        groupSelections: [{ applicationGroupId: fixture.exclusiveGroup.id, rank: 1 }],
        interviewAvailability: [
          { startsAt: new Date("2026-10-13T12:00:00Z"), endsAt: new Date("2026-10-13T14:30:00Z") },
        ],
      })
    })

    vi.setSystemTime(closedTime)

    const initialProposal = await matchingService.generateInterviews(dbClient, fixture.applicationPeriod.id)

    await dbClient.$transaction(async (handle) => {
      return matchingService.saveGeneratedInterviews(handle, fixture.applicationPeriod.id, initialProposal)
    })

    expect(initialProposal.interviews[0].startsAt).toEqual(new Date("2026-10-13T12:00:00Z"))

    vi.setSystemTime(new Date("2026-10-13T11:00:00Z"))

    await expect(matchingService.prepareInterviewPublication(dbClient, fixture.applicationPeriod.id)).rejects.toThrow(
      FailedPreconditionError
    )

    await expect(service.getPeriodById(dbClient, fixture.applicationPeriod.id)).resolves.toMatchObject({
      interviewsPublishedAt: null,
    })

    const freshProposal = await matchingService.generateInterviews(dbClient, fixture.applicationPeriod.id)

    expect(freshProposal.interviews[0].startsAt).toEqual(new Date("2026-10-13T14:00:00Z"))

    await dbClient.$transaction(async (handle) => {
      return matchingService.saveGeneratedInterviews(handle, fixture.applicationPeriod.id, freshProposal)
    })

    const publication = await matchingService.prepareInterviewPublication(dbClient, fixture.applicationPeriod.id)

    await dbClient.$transaction(async (handle) => {
      return matchingService.confirmInterviews(handle, fixture.applicationPeriod.id, publication)
    })

    const published = await service.findApplicantView(dbClient, "applicant", fixture.applicationPeriod.id)

    expect(published?.groups[0].interview?.startsAt).toEqual(new Date("2026-10-13T14:00:00Z"))
  })

  it("regenerates one period without deleting another period's assignments", async () => {
    const original = await createApplicationFixture()
    const other = await createApplicationFixture()

    vi.setSystemTime(closedTime)

    await generateInterviewSchedule(original.applicationPeriod.id)

    const originalInterviews = await repository.findManyInterviewsByPeriodId(dbClient, original.applicationPeriod.id)

    await generateInterviewSchedule(other.applicationPeriod.id)
    await generateInterviewSchedule(other.applicationPeriod.id)

    await expect(repository.findManyInterviewsByPeriodId(dbClient, original.applicationPeriod.id)).resolves.toEqual(
      originalInterviews
    )
    await expect(service.getInterviewSchedule(dbClient, other.applicationPeriod.id)).resolves.toMatchObject({
      matchedInterviews: 1,
    })
  })

  it("schedules one applicant manually without creating an assignment for another applicant", async () => {
    const fixture = await createApplicationFixture()
    const otherApplication = await dbClient.$transaction(async (handle) => {
      return service.submitApplication(handle, "other-applicant", fixture.submission)
    })
    const selection = fixture.application.groupSelections.find((candidate) => {
      return candidate.applicationGroupId === fixture.exclusiveGroup.id
    })
    const blocks = await service.findManyInterviewBlocksByGroupId(dbClient, fixture.exclusiveGroup.id)

    if (selection === undefined) {
      throw new Error("The fixture must select the exclusive group")
    }

    vi.setSystemTime(closedTime)

    const interview = await dbClient.$transaction(async (handle) => {
      return service.scheduleInterview(handle, selection.id, {
        interviewBlockId: blocks[0].id,
        startsAt: interviewStartsAt,
        endsAt: interviewEndsAt,
      })
    })

    await expect(service.getInterviewById(dbClient, interview.id)).resolves.toEqual(interview)

    const schedule = await service.getInterviewSchedule(dbClient, fixture.applicationPeriod.id)
    const matched = schedule.groups.flatMap((group) => group.matchedInterviews)
    const unmatched = schedule.groups.flatMap((group) => group.unmatchedApplicants)

    expect(matched.map((assignment) => assignment.applicationId)).toEqual([fixture.application.id])
    expect(unmatched.filter((applicant) => applicant.applicationId === otherApplication.id)).toHaveLength(2)
  })

  it("restricts moves to organizers and active members of the published committee and keeps each previous slot", async () => {
    const { applicationPeriod, exclusiveGroup } = await createApplicationFixture()
    const member = await applicationCaller("interviewer", ["dotkom"])
    const organizer = await applicationCaller("other-organizer", [])
    const outsider = await applicationCaller("other-applicant", ["backlog"])
    const [block] = await service.findManyInterviewBlocksByGroupId(dbClient, exclusiveGroup.id)

    vi.setSystemTime(closedTime)

    const schedule = await generateInterviewSchedule(applicationPeriod.id)
    const [interview] = schedule.groups.flatMap((group) => group.matchedInterviews)
    const target = { interviewId: interview.id }
    const placement = {
      locationName: "Room 2",
      startsAt: new Date("2026-10-17T18:15:00Z"),
    }
    const move = { ...target, interview: placement }

    await expect(member.rescheduleInterview(move)).rejects.toMatchObject({ code: "FORBIDDEN" })

    await publishInterviewSchedule(applicationPeriod.id)
    await dbClient.groupMembership.create({
      data: {
        groupId: "backlog",
        userId: "other-applicant",
        start: openTime,
      },
    })

    await expect(outsider.rescheduleInterview(move)).rejects.toMatchObject({ code: "FORBIDDEN" })

    await member.rescheduleInterview(move)

    const movedApplicant = await service.findApplicantView(dbClient, "applicant", applicationPeriod.id)
    const movedInterview = movedApplicant?.groups.find((group) => group.id === exclusiveGroup.id)?.interview

    expect(movedInterview).toMatchObject({
      startsAt: placement.startsAt,
      endsAt: new Date("2026-10-17T18:45:00Z"),
      locationName: "Room 2",
      locationUrl: null,
    })

    await member.rescheduleInterview(move)

    const movedAt = new Date("2026-10-12T06:00:00Z")
    vi.setSystemTime(movedAt)

    const original = {
      ...target,
      interview: {
        startsAt: interviewStartsAt,
        locationName: block.locationName,
      },
    }

    await organizer.rescheduleInterview(original)

    const [matching] = await member.findManyGroupMatchings({ applicationPeriodId: applicationPeriod.id })
    const [updated] = matching.matchedInterviews

    expect(updated.startsAt).toEqual(interviewStartsAt)
    expect(updated.locationUrl).toEqual(block.locationUrl)
    expect(updated.moveHistory).toEqual([
      {
        startsAt: placement.startsAt,
        endsAt: new Date("2026-10-17T18:45:00Z"),
        locationName: "Room 2",
        movedById: "other-organizer",
        movedByName: "other-organizer",
        movedAt,
      },
      {
        startsAt: interviewStartsAt,
        endsAt: interviewEndsAt,
        locationName: "Room 1",
        movedById: "interviewer",
        movedByName: "Interviewer",
        movedAt: closedTime,
      },
    ])

    const applicant = await service.findApplicantView(dbClient, "applicant", applicationPeriod.id)
    const applicantInterview = applicant?.groups.find((group) => group.id === exclusiveGroup.id)?.interview

    expect(applicantInterview).toMatchObject({ startsAt: interviewStartsAt })
    expect(applicantInterview).not.toHaveProperty("moveHistory")

    await dbClient.groupMembership.updateMany({
      where: {
        userId: "interviewer",
      },
      data: {
        end: movedAt,
      },
    })

    await expect(member.rescheduleInterview(move)).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  it("assigns a published applicant a first slot and keeps it in the history when moved", async () => {
    const { applicationPeriod, submission, exclusiveGroup } = await createApplicationFixture()
    await service.submitApplication(dbClient, "other-applicant", submission)

    const member = await applicationCaller("interviewer", ["dotkom"])
    const organizer = await applicationCaller("other-organizer", [])
    const outsider = await applicationCaller("other-applicant", [])

    vi.setSystemTime(closedTime)

    const schedule = await generateInterviewSchedule(applicationPeriod.id)
    const group = schedule.groups.find((candidate) => candidate.applicationGroupId === exclusiveGroup.id)

    if (group === undefined) {
      throw new Error("The schedule must include Dotkom")
    }

    const [applicant] = group.unmatchedApplicants
    const input = {
      groupSelectionId: applicant.groupSelectionId,
      interview: {
        startsAt: new Date("2026-10-17T18:15:00Z"),
        locationName: "Room 2",
        locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=2",
      },
    }

    await expect(organizer.assignInterview(input)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" })

    await publishInterviewSchedule(applicationPeriod.id)

    await expect(outsider.assignInterview(input)).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      member.assignInterview({
        ...input,
        interview: {
          startsAt: new Date("2026-10-12T09:15:00Z"),
          locationName: " room 1 ",
        },
      })
    ).rejects.toMatchObject({ code: "CONFLICT" })

    const interview = await member.assignInterview(input)

    await expect(organizer.assignInterview(input)).rejects.toMatchObject({ code: "CONFLICT" })

    const [matching] = await member.findManyGroupMatchings({ applicationPeriodId: applicationPeriod.id })
    const assigned = matching.matchedInterviews.find((candidate) => candidate.id === interview.id)
    const expectedSlot = {
      ...input.interview,
      endsAt: new Date("2026-10-17T18:45:00Z"),
    }

    expect(matching.unmatchedApplicants).toHaveLength(0)
    expect(assigned).toMatchObject({
      ...expectedSlot,
      applicationId: applicant.applicationId,
      interviewBlockId: null,
    })
    expect(assigned?.moveHistory).toBeUndefined()

    const details = await member.getApplicantDetails({
      applicationId: applicant.applicationId,
      applicationGroupId: exclusiveGroup.id,
    })

    expect(details.groupSelections[0].interview).toMatchObject(expectedSlot)

    const moved = await organizer.rescheduleInterview({
      interviewId: interview.id,
      interview: {
        startsAt: interviewStartsAt,
        locationName: "Room 3",
      },
    })

    expect(moved.moveHistory).toMatchObject([
      {
        startsAt: expectedSlot.startsAt,
        endsAt: expectedSlot.endsAt,
        locationName: expectedSlot.locationName,
        movedById: "other-organizer",
      },
    ])
  })

  it("allows simultaneous interviews from the same block only in different rooms", async () => {
    const { applicationPeriod, submission, exclusiveGroup } = await createApplicationFixture()
    await service.submitApplication(dbClient, "other-applicant", submission)
    vi.setSystemTime(closedTime)

    const schedule = await generateInterviewSchedule(applicationPeriod.id)
    const group = schedule.groups.find((candidate) => candidate.applicationGroupId === exclusiveGroup.id)

    if (group === undefined) {
      throw new Error("The schedule must include Dotkom")
    }

    const [first] = group.matchedInterviews
    const [other] = group.unmatchedApplicants

    await publishInterviewSchedule(applicationPeriod.id)

    if (first.interviewBlockId === null) {
      throw new Error("The generated interview must have a block")
    }

    const second = await service.scheduleInterview(dbClient, other.groupSelectionId, {
      interviewBlockId: first.interviewBlockId,
      startsAt: interviewEndsAt,
      endsAt: new Date("2026-10-12T10:00:00Z"),
    })
    const member = await applicationCaller("interviewer", ["dotkom"])
    const target = {
      interviewId: second.id,
      interview: { startsAt: first.startsAt, locationName: "Room 2" },
    }

    await expect(
      member.rescheduleInterview({
        ...target,
        interview: { startsAt: first.startsAt, locationName: " room 1 " },
      })
    ).rejects.toMatchObject({ code: "CONFLICT" })

    await member.rescheduleInterview(target)

    await expect(
      member.rescheduleInterview({
        interviewId: first.id,
        interview: { startsAt: new Date("2026-10-12T09:15:00Z"), locationName: "Room 2" },
      })
    ).rejects.toMatchObject({ code: "CONFLICT" })

    const [matching] = await member.findManyGroupMatchings({ applicationPeriodId: applicationPeriod.id })

    expect(matching.matchedInterviews).toHaveLength(2)
    expect(matching.matchedInterviews).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.id, startsAt: first.startsAt, locationName: "Room 1" }),
        expect.objectContaining({ id: second.id, startsAt: first.startsAt, locationName: "Room 2" }),
      ])
    )
  })

  it("regenerates the draft and applies individual corrections to the published schedule", async () => {
    const fixture = await createApplicationFixture()

    vi.setSystemTime(closedTime)

    const generated = await generateInterviewSchedule(fixture.applicationPeriod.id)
    const initialInterview = generated.groups.flatMap((group) => group.matchedInterviews)[0]

    expect(generated.totalWantedInterviews).toBe(2)
    expect(generated.matchedInterviews).toBe(1)

    const unpublished = await service.findApplicantView(dbClient, "applicant", fixture.applicationPeriod.id)

    expect(unpublished?.groups.every((group) => group.interview === null)).toBe(true)

    const regenerated = await generateInterviewSchedule(fixture.applicationPeriod.id)
    const regeneratedInterview = regenerated.groups.flatMap((group) => group.matchedInterviews)[0]

    expect(regeneratedInterview.id).not.toBe(initialInterview.id)

    await publishInterviewSchedule(fixture.applicationPeriod.id)

    const published = await service.findApplicantView(dbClient, "applicant", fixture.applicationPeriod.id)

    expect(published?.groups.filter((group) => group.interview !== null)).toHaveLength(1)
    expect(published?.interviewsPublishedAt).toEqual(closedTime)

    const rescheduled = await dbClient.$transaction(async (handle) => {
      return service.rescheduleInterview(
        handle,
        regeneratedInterview.id,
        {
          locationName: regeneratedInterview.locationName,
          startsAt: new Date("2026-10-12T10:00:00Z"),
        },
        { userId: "organizer", groupIds: [] }
      )
    })

    await expect(service.getInterviewById(dbClient, rescheduled.id)).resolves.toEqual(rescheduled)

    const details = await service.getApplicantDetailsById(dbClient, fixture.application.id)

    expect(details.name).toBe("Applicant")
    expect(details.groupSelections.find((selection) => selection.groupId === "dotkom")?.interview).toMatchObject({
      startsAt: rescheduled.startsAt,
    })

    await dbClient.$transaction(async (handle) => {
      return service.cancelInterview(handle, rescheduled.id)
    })

    await expect(service.getInterviewById(dbClient, rescheduled.id)).rejects.toThrow(NotFoundError)
    await expect(service.getPeriodById(dbClient, fixture.applicationPeriod.id)).resolves.toMatchObject({
      interviewsPublishedAt: closedTime,
    })
  })

  it("preserves draft assignments on rename and rolls back a rejected policy change", async () => {
    const fixture = await createApplicationFixture()

    vi.setSystemTime(closedTime)

    await generateInterviewSchedule(fixture.applicationPeriod.id)

    const originalInterviews = await repository.findManyInterviewsByPeriodId(dbClient, fixture.applicationPeriod.id)

    await dbClient.$transaction(async (handle) => {
      return service.updatePeriod(handle, fixture.applicationPeriod.id, {
        applicationPeriod: {
          name: "Renamed period",
        },
        groups: fixture.applicationGroups,
      })
    })

    await expect(repository.findManyInterviewsByPeriodId(dbClient, fixture.applicationPeriod.id)).resolves.toEqual(
      originalInterviews
    )

    const policyChange = dbClient.$transaction(async (handle) => {
      return service.updatePeriod(handle, fixture.applicationPeriod.id, {
        applicationPeriod: {},
        groups: fixture.applicationGroups.map((group) => {
          return {
            ...group,
            type: "ADDITIVE",
          }
        }),
      })
    })

    await expect(policyChange).rejects.toThrow(FailedPreconditionError)
    await expect(repository.findManyInterviewsByPeriodId(dbClient, fixture.applicationPeriod.id)).resolves.toEqual(
      originalInterviews
    )
    await expect(service.getApplicationGroupById(dbClient, fixture.exclusiveGroup.id)).resolves.toMatchObject({
      type: "EXCLUSIVE",
    })
  })

  it("clears drafts and can revert publication without removing applicants", async () => {
    const fixture = await createApplicationFixture()

    vi.setSystemTime(closedTime)

    await generateInterviewSchedule(fixture.applicationPeriod.id)

    await dbClient.$transaction(async (handle) => {
      await service.clearInterviews(handle, fixture.applicationPeriod.id)
    })

    expect(await dbClient.committeeApplicationInterview.count()).toBe(0)

    await generateInterviewSchedule(fixture.applicationPeriod.id)
    await publishInterviewSchedule(fixture.applicationPeriod.id)

    await dbClient.$transaction(async (handle) => {
      await service.revertInterviewPublicationAndMatching(handle, fixture.applicationPeriod.id)
    })

    await expect(service.getInterviewSchedule(dbClient, fixture.applicationPeriod.id)).resolves.toMatchObject({
      totalWantedInterviews: 2,
      matchedInterviews: 0,
      interviewsPublishedAt: null,
    })

    await expect(service.getApplicationById(dbClient, fixture.application.id)).resolves.toEqual(fixture.application)
  })

  it("deletes an entire period in dependency order without touching another period", async () => {
    const original = await createApplicationFixture()
    const survivor = await createApplicationFixture()

    vi.setSystemTime(closedTime)

    await generateInterviewSchedule(original.applicationPeriod.id)

    await dbClient.$transaction(async (handle) => {
      await service.deletePeriod(handle, original.applicationPeriod.id)
    })

    await expect(service.getPeriodById(dbClient, original.applicationPeriod.id)).rejects.toThrow(NotFoundError)
    await expect(service.getApplicationById(dbClient, original.application.id)).rejects.toThrow(NotFoundError)
    await expect(service.getApplicationGroupById(dbClient, original.exclusiveGroup.id)).rejects.toThrow(NotFoundError)
    await expect(service.getApplicantDetailsById(dbClient, original.application.id)).rejects.toThrow(NotFoundError)

    expect(await dbClient.committeeApplicationInterview.count()).toBe(0)

    await expect(service.getApplicationById(dbClient, survivor.application.id)).resolves.toEqual(survivor.application)
    expect(await dbClient.group.count()).toBe(3)
    expect(await dbClient.user.count()).toBe(5)
  })
})
