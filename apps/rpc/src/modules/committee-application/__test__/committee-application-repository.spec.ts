import type { DBHandle } from "@dotkomonline/db"
import { describe, expect, it } from "vitest"
import { mockDeep } from "vitest-mock-extended"
import { z } from "zod"
import { getEncryptionService, getLocalEncryptionKeyProvider } from "../../encryption/encryption-service"
import { getCommitteeApplicationRepository } from "../committee-application-repository"

const keyProvider = getLocalEncryptionKeyProvider(Buffer.alloc(32, 1).toString("base64"))
const repository = getCommitteeApplicationRepository(keyProvider)
const currentTime = new Date("2026-10-06T12:00:00Z")
const period = {
  id: "period",
  organizerIds: ["organizer", "other-organizer"],
  // The fixed period key lets us check compatibility with previously stored lookup tokens.
  encryptedKey:
    "eyJhbGciOiJBMjU2S1ciLCJlbmMiOiJBMjU2R0NNIiwiY29udGV4dCI6InBlcmlvZCJ9.R-gf6FhdqJbJHk4Ask7H4GqxM45oHufXgL13Oe_dZMHXgIv7tNQEHA.rHrlDTbCfD0bAO9k.cmzlhocxuzHdPH_m4ViMdimXWZJn4ZkFlkHDRtWHoeR1zrX7SUpdyxMD86Y.mVi05dy3-AJ7fH6DlF2d6A",
  createdAt: currentTime,
  updatedAt: currentTime,
  name: "Komitéopptak",
  isDraft: false,
  isAcceptingApplications: true,
  applicationsOpenAt: new Date("2026-10-01"),
  applicationsCloseAt: new Date("2026-10-11T20:00:00Z"),
  interviewsStartDate: new Date("2026-10-12T07:00:00Z"),
  interviewsEndDate: new Date("2026-10-15T15:00:00Z"),
  interviewsPublishedAt: null,
  interviewsStartTime: new Date("1970-01-01T09:00:00Z"),
  interviewsEndTime: new Date("1970-01-01T17:00:00Z"),
}
const group = {
  id: "participation",
  groupId: "dotkom",
  applicationPeriodId: period.id,
  createdAt: currentTime,
  updatedAt: currentTime,
  type: "EXCLUSIVE",
  interviewDuration: "MINUTES_30",
  group: {
    name: "Drifts- og utviklingskomiteen",
    abbreviation: "Dotkom",
    preferredDisplayName: "ABBREVIATION",
    description: "<p>Vi lager nettsider.</p>",
    imageUrl: null,
  },
}
const interviewBlock = {
  id: "block",
  applicationGroupId: group.id,
  createdAt: currentTime,
  updatedAt: currentTime,
  startsAt: new Date("2026-10-12T07:00:00Z"),
  endsAt: new Date("2026-10-12T15:00:00Z"),
  locationName: "Room",
  locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
}
const interview = {
  id: "interview",
  groupSelectionId: "selection",
  applicationGroupId: group.id,
  interviewBlockId: interviewBlock.id,
  createdAt: currentTime,
  updatedAt: currentTime,
  startsAt: new Date("2026-10-12T09:00:00Z"),
  endsAt: new Date("2026-10-12T09:30:00Z"),
  interviewBlock,
}
const selection = {
  id: "selection",
  applicationId: "application",
  applicationPeriodId: period.id,
  applicationGroupId: group.id,
  rank: 1,
  createdAt: currentTime,
  updatedAt: currentTime,
  applicationGroup: group,
  interview,
}
const availability = {
  id: "availability",
  applicationId: "application",
  createdAt: currentTime,
  updatedAt: currentTime,
  startsAt: interviewBlock.startsAt,
  endsAt: interviewBlock.endsAt,
}
const application = {
  id: "application",
  userId: "user",
  applicationPeriodId: period.id,
  createdAt: currentTime,
  updatedAt: currentTime,
  aboutMe: "About me",
  studyYear: 2,
  groupSelections: [selection],
  availabilityBlocks: [availability],
  applicationPeriod: period,
}
const body = { ...application, submittedAt: application.createdAt, editedAt: currentTime }

function setupWrites(applicationPeriod = period) {
  const handle = mockDeep<DBHandle>()
  handle.committeeApplicationPeriod.findUniqueOrThrow.mockResolvedValue(applicationPeriod)
  handle.committeeApplicationGroupSelection.findUniqueOrThrow.mockResolvedValue({
    application: { applicationPeriod },
  } as never)
  handle.committeeApplication.create.mockResolvedValue({
    id: application.id,
    applicationPeriodId: applicationPeriod.id,
  } as never)
  handle.committeeApplicationInterview.create.mockResolvedValue(interview as never)

  return handle
}

async function writeApplication(id = application.id, submission = body, applicationPeriod = period) {
  const handle = setupWrites(applicationPeriod)

  await repository.createApplication(handle, applicationPeriod.id, submission, id)

  const { groupSelections, ...row } = handle.committeeApplication.create.mock.calls[0][0].data

  return {
    ...row,
    id: String(row.id),
    applicationPeriodId: String(row.applicationPeriodId),
    submittedAtHour: new Date(row.submittedAtHour),
  }
}

async function writeInterview(assignment = interview) {
  const handle = setupWrites()

  await repository.createInterview(handle, assignment)

  const row = handle.committeeApplicationInterview.create.mock.calls[0][0].data

  return {
    ...row,
    id: String(row.id),
    groupSelectionId: String(row.groupSelectionId),
  }
}

async function writeAttendee(groupSelectionId: string, userId: string) {
  const handle = setupWrites()

  await repository.addInterviewAttendee(handle, groupSelectionId, userId)

  const row = handle.committeeApplicationInterviewAttendee.upsert.mock.calls[0][0].create

  return {
    ...row,
    id: String(row.id),
    groupSelectionId: String(row.groupSelectionId),
  }
}

const storedApplication = await writeApplication()
const storedInterview = {
  ...(await writeInterview()),
  createdAt: currentTime,
  updatedAt: currentTime,
}

function readApplication(row: typeof storedApplication) {
  const handle = mockDeep<DBHandle>()
  const stored = { ...row, applicationPeriod: period }
  handle.committeeApplication.findUnique.mockResolvedValue(stored)

  return repository.findApplicationById(handle, row.id)
}

function setupApplicantView(interviewsPublishedAt: Date | null) {
  const handle = mockDeep<DBHandle>()
  handle.committeeApplicationPeriod.findMany.mockResolvedValue([{ ...period, interviewsPublishedAt }])
  handle.committeeApplication.findUnique.mockResolvedValue({
    ...storedApplication,
    groupSelections: [{ id: selection.id, interview: storedInterview, interviewAttendees: [] }],
  } as never)
  handle.committeeApplicationGroup.findMany.mockResolvedValue([
    { ...group, interviewBlocks: [interviewBlock] },
  ] as never)
  handle.user.findMany.mockResolvedValue([{ id: application.userId }] as never)

  return handle
}

describe("committee application read views", () => {
  it("retrieves the applications and groups used for matching", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplicationPeriod.findUnique.mockResolvedValue({
      ...period,
      applications: [storedApplication],
      groups: [
        {
          ...group,
          interviewBlocks: [interviewBlock],
        },
      ],
    } as never)

    const result = await repository.findInterviewMatchingInput(handle, period.id)

    expect(result?.applications).toEqual([{ id: application.id }])
    expect(result?.groupSelections[0].id).toBe(selection.id)
    expect(result?.interviewBlocks[0].id).toBe(interviewBlock.id)

    expect(result?.groups[0].id).toBe(group.id)
  })
})

describe("committee application persistence", () => {
  it("reproduces stored owner, interviewer and room-slot lookup tokens", async () => {
    const attendee = await writeAttendee(selection.id, "interviewer")

    expect(storedApplication.applicantLookupToken).toBe("osPf57O-Y1f-HDBhbvFu6hCBSQ2lkILk5Dcde5hoqYk")
    expect(attendee.id).toBe("sqS-FFtRo_TpHKPdiHBliFzPend-47xp1Fpg-oJGMyQ")
    expect(storedInterview.interviewSlotLookupToken).toBe("6RcnXvZqjxD39gKQAOnncJ5zQ7W_wXeT0S-rhv5pUxs")
  })

  it("encrypts private values and scopes lookup tokens to their period and purpose", async () => {
    const otherPeriod = {
      ...period,
      id: "other-period",
      encryptedKey: await keyProvider.createEncryptedKey("other-period"),
    }
    const other = await writeApplication(application.id, body, otherPeriod)
    const attendee = await writeAttendee(selection.id, "interviewer")
    const otherSignup = await writeAttendee("someone-else", "interviewer")
    const secondWrite = await writeApplication()
    const movedInterview = await writeInterview({
      ...interview,
      id: "another-interview",
      groupSelectionId: "someone-else",
    })

    expect(secondWrite.encryptedSubmission).not.toEqual(storedApplication.encryptedSubmission)
    expect(secondWrite.applicantLookupToken).toEqual(storedApplication.applicantLookupToken)
    expect(secondWrite.applicantLookupToken).not.toEqual(application.userId)
    expect(other.applicantLookupToken).not.toEqual(secondWrite.applicantLookupToken)
    expect(movedInterview.interviewSlotLookupToken).toEqual(storedInterview.interviewSlotLookupToken)
    expect(attendee.id).not.toBe(otherSignup.id)
    expect(Object.keys(movedInterview).sort()).toEqual([
      "encryptedAssignment",
      "groupSelectionId",
      "id",
      "interviewSlotLookupToken",
    ])
    expect(Object.keys(attendee).sort()).toEqual(["encryptedAttendeeUserId", "groupSelectionId", "id"])
    expect(attendee.encryptedAttendeeUserId).not.toContain("interviewer")

    const encryption = await getEncryptionService({
      keyProvider,
      keyContext: period.id,
      encryptedKey: period.encryptedKey,
      namespace: "committee-application",
    })
    await expect(encryption.decrypt(z.string(), attendee.encryptedAttendeeUserId)).resolves.toBe("interviewer")

    const detailsHandle = setupApplicantView(currentTime)
    detailsHandle.user.findMany.mockResolvedValue([{ id: application.userId }, { id: "interviewer" }] as never)
    const signup = { ...attendee, createdAt: currentTime }
    const storedSelection = { ...selection, interview: storedInterview, interviewAttendees: [signup] }
    const details = { ...storedApplication, applicationPeriod: period, groupSelections: [storedSelection] }
    detailsHandle.committeeApplication.findUnique.mockResolvedValue(details)

    const applicant = await repository.findApplicantDetailsById(detailsHandle, application.id)
    expect(applicant?.groupSelections[0].interviewAttendees).toMatchObject([{ userId: "interviewer" }])
  })

  it("stores only the submission hour and paginates by the exact encrypted time", async () => {
    const handle = mockDeep<DBHandle>()
    const firstTime = new Date("2026-10-06T12:03:14.561Z")
    const lastTime = new Date("2026-10-06T12:55:35.790Z")
    const editTime = new Date("2026-10-07T14:22:03.215Z")
    const idsAndTimes = [
      { id: "a", submittedAt: firstTime },
      { id: "c", submittedAt: lastTime },
      { id: "b", submittedAt: lastTime },
    ]
    const rows = []

    for (const { id, submittedAt } of idsAndTimes) {
      rows.push(await writeApplication(id, { ...body, submittedAt, editedAt: editTime }))
    }

    handle.committeeApplication.findMany.mockResolvedValue(rows)
    handle.committeeApplicationPeriod.findUniqueOrThrow.mockResolvedValue(period)

    for (const row of rows) {
      expect(row.submittedAtHour).toEqual(currentTime)
      expect(Object.keys(row).sort()).toEqual([
        "applicantLookupToken",
        "applicationPeriodId",
        "encryptedSubmission",
        "id",
        "submittedAtHour",
      ])
    }

    const applications = await repository.findManyApplicationsByPeriodId(handle, period.id)
    expect(applications.map(({ id, createdAt, updatedAt }) => ({ id, createdAt, updatedAt }))).toEqual([
      { id: "b", createdAt: lastTime, updatedAt: editTime },
      { id: "c", createdAt: lastTime, updatedAt: editTime },
      { id: "a", createdAt: firstTime, updatedAt: editTime },
    ])

    const next = await repository.findManyApplicationsByPeriodId(handle, period.id, { cursor: "b", take: 1 })
    const previous = await repository.findManyApplicationsByPeriodId(handle, period.id, { cursor: "a", take: -1 })
    const missing = await repository.findManyApplicationsByPeriodId(handle, period.id, { cursor: "missing", take: 1 })

    expect(next.map((application) => application.id)).toEqual(["c"])
    expect(previous.map((application) => application.id)).toEqual(["c"])
    expect(missing).toEqual([])
  })

  it("publishes every selected applicant, including unmatched applicants, and removes the lists on unpublish", async () => {
    const handle = mockDeep<DBHandle>()
    handle.committeeApplicationPeriod.findUniqueOrThrow.mockResolvedValue(period)
    handle.committeeApplicationPeriod.update.mockResolvedValue(period)
    handle.committeeApplication.findMany.mockResolvedValue([storedApplication])
    handle.committeeApplicationGroup.findMany.mockResolvedValue([{ id: group.id }, { id: "another-group" }] as never)

    await repository.setInterviewsPublishedAt(handle, period.id, currentTime)

    const writes = handle.committeeApplicationGroup.update.mock.calls
    expect(writes).toHaveLength(2)

    for (const [args] of writes) {
      const id = String(args.where.id)
      const ciphertext = String(args.data.encryptedPublishedApplicationIds)
      const publishedGroup = {
        id,
        applicationPeriodId: period.id,
        encryptedPublishedApplicationIds: ciphertext,
      }
      handle.committeeApplicationGroup.findFirst.mockResolvedValue(publishedGroup as never)
      await expect(repository.isApplicationPublishedToGroup(handle, application.id, id)).resolves.toBe(id === group.id)
    }

    await repository.setInterviewsPublishedAt(handle, period.id, null)

    expect(handle.committeeApplicationGroup.updateMany).toHaveBeenCalledWith({
      where: {
        applicationPeriodId: period.id,
      },
      data: {
        encryptedPublishedApplicationIds: null,
      },
    })
  })

  it("keeps the survivor's application when accounts merge and re-encrypts an application when only the old account applied", async () => {
    const handle = mockDeep<DBHandle>()
    const toUserId = "new-account"
    const attendee = await writeAttendee(selection.id, application.userId)
    handle.committeeApplicationPeriod.findMany.mockResolvedValue([
      { ...period, organizerIds: [application.userId, toUserId] },
    ])
    handle.committeeApplicationInterviewAttendee.findMany.mockResolvedValue([{ ...attendee, createdAt: currentTime }])
    handle.committeeApplication.findUnique.mockResolvedValueOnce(storedApplication).mockResolvedValueOnce(null)

    await repository.reassignUser(handle, application.userId, toUserId)

    expect(handle.committeeApplicationPeriod.update).toHaveBeenCalledWith({
      where: {
        id: period.id,
      },
      data: {
        organizerIds: [toUserId],
      },
    })

    const update = handle.committeeApplication.update.mock.calls[0][0].data
    const updated = await readApplication({
      ...storedApplication,
      ...update,
    } as typeof storedApplication)
    expect(updated?.userId).toBe(toUserId)
    expect(updated?.aboutMe).toBe(body.aboutMe)
    const expectedAttendee = await writeAttendee(selection.id, toUserId)
    expect(handle.committeeApplicationInterviewAttendee.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: expectedAttendee.id },
      })
    )
    expect(handle.committeeApplicationInterviewAttendee.delete).toHaveBeenCalledWith({ where: { id: attendee.id } })
    handle.committeeApplication.findUnique
      .mockResolvedValueOnce(storedApplication)
      .mockResolvedValueOnce({ ...storedApplication, id: "survivor-application" })

    await repository.reassignUser(handle, application.userId, toUserId)

    expect(handle.committeeApplication.delete).toHaveBeenCalledWith({ where: { id: application.id } })
    expect(handle.committeeApplication.update).toHaveBeenCalledTimes(1)
  })

  it("persists null ranks for additive selections", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplicationPeriod.findUniqueOrThrow.mockResolvedValue(period)
    handle.committeeApplication.create.mockResolvedValue(storedApplication)

    const submitted = await repository.submitApplication(handle, "user", {
      applicationPeriodId: period.id,
      aboutMe: application.aboutMe,
      studyYear: 2,
      groupSelections: [
        {
          applicationGroupId: "additive",
          rank: null,
        },
      ],
      interviewAvailability: [
        {
          startsAt: availability.startsAt,
          endsAt: availability.endsAt,
        },
      ],
    })

    const write = handle.committeeApplication.create.mock.calls[0][0].data

    expect(write.groupSelections?.createMany?.data).toEqual([{ id: submitted.groupSelections[0].id }])
    expect(write).not.toHaveProperty("userId")
    expect(write).not.toHaveProperty("aboutMe")
    expect(write).not.toHaveProperty("studyYear")
    expect(write).not.toHaveProperty("availabilityBlocks")
    expect(submitted.groupSelections[0].rank).toBeNull()
    const saved = await readApplication({
      ...storedApplication,
      ...write,
      id: String(write.id),
    } as typeof storedApplication)
    expect(saved?.groupSelections).toMatchObject([
      { id: submitted.groupSelections[0].id, applicationGroupId: "additive", rank: null },
    ])
  })
})
