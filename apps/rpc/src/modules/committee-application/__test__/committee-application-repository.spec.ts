import type { DBHandle } from "@dotkomonline/db"
import { assert, describe, expect, it } from "vitest"
import { z } from "zod"
import { mockDeep } from "vitest-mock-extended"
import { getLocalEncryptionKeyProvider } from "../../encryption/encryption-service"
import { getCommitteeApplicationEncryption } from "../committee-application-encryption"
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
  representativeIds: ["leader"],
  group: {
    name: "Drifts- og utviklingskomiteen",
    slug: "dotkom",
    type: "COMMITTEE",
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
}
const selection = {
  id: "selection",
  applicationGroupId: group.id,
  rank: 1,
}
const availability = {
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

async function writeApplication(id = application.id, submission = application, applicationPeriod = period) {
  const handle = setupWrites(applicationPeriod)

  await repository.create(handle, {
    ...submission,
    id,
    applicationPeriodId: applicationPeriod.id,
  })

  const { groupSelections, ...row } = handle.committeeApplication.create.mock.calls[0][0].data

  assert(row.createdAt instanceof Date)
  assert(row.updatedAt instanceof Date)

  return {
    ...row,
    id: String(row.id),
    applicationPeriodId: String(row.applicationPeriodId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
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

  return repository.findById(handle, row.id)
}

describe("committee application persistence", () => {
  it("reproduces stored owner and room-slot lookup tokens", async () => {
    expect(storedApplication.applicantLookupToken).toBe("osPf57O-Y1f-HDBhbvFu6hCBSQ2lkILk5Dcde5hoqYk")
    expect(storedInterview.interviewSlotLookupToken).toBe("6RcnXvZqjxD39gKQAOnncJ5zQ7W_wXeT0S-rhv5pUxs")
  })

  it("encrypts private values and scopes lookup tokens to their period and purpose", async () => {
    const otherPeriod = {
      ...period,
      id: "other-period",
      encryptedKey: await keyProvider.createEncryptedKey("other-period"),
    }
    const other = await writeApplication(application.id, application, otherPeriod)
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
    expect(Object.keys(movedInterview).sort()).toEqual([
      "encryptedAssignment",
      "groupSelectionId",
      "id",
      "interviewSlotLookupToken",
    ])

    const detailsHandle = mockDeep<DBHandle>()
    const storedSelection = { ...selection, interview: storedInterview }
    const details = { ...storedApplication, applicationPeriod: period, groupSelections: [storedSelection] }
    detailsHandle.committeeApplication.findUnique.mockResolvedValue(details)

    const applicant = await repository.findWithInterviewsById(detailsHandle, application.id)
    expect(applicant?.groupSelections[0].interview).toMatchObject(interview)
  })

  it("stores the exact submission and edit times on the application row", async () => {
    const createdAt = new Date("2026-10-06T12:03:14.561Z")
    const updatedAt = new Date("2026-10-07T14:22:03.215Z")
    const row = await writeApplication(application.id, { ...application, createdAt, updatedAt })
    const encryption = await getCommitteeApplicationEncryption(keyProvider).forPeriod(period)
    const submission = await encryption.decrypt(z.record(z.string(), z.unknown()), row.encryptedSubmission)

    expect(Object.keys(submission).sort()).toEqual([
      "aboutMe",
      "availabilityBlocks",
      "groupSelections",
      "studyYear",
      "userId",
    ])
    expect(row).toMatchObject({ createdAt, updatedAt })
    expect(Object.keys(row).sort()).toEqual([
      "applicantLookupToken",
      "applicationPeriodId",
      "createdAt",
      "encryptedSubmission",
      "id",
      "updatedAt",
    ])
    await expect(readApplication(row)).resolves.toMatchObject({ createdAt, updatedAt })
  })

  it("encrypts the published list and recovers its application IDs", async () => {
    const handle = setupWrites()
    const applicationIds = [application.id]

    await repository.updatePublishedApplicationLists(handle, period.id, [
      {
        applicationGroupId: group.id,
        applicationIds,
      },
    ])

    const [write] = handle.committeeApplicationGroup.update.mock.calls[0]
    const encryptedPublishedApplicationIds = String(write.data.encryptedPublishedApplicationIds)
    expect(encryptedPublishedApplicationIds).not.toContain(application.id)

    handle.committeeApplicationGroup.findFirst.mockResolvedValue({
      applicationPeriod: period,
      encryptedPublishedApplicationIds,
    } as never)

    await expect(repository.findPublishedApplicationIdsByGroupId(handle, group.id)).resolves.toEqual(applicationIds)
  })

  it("persists null ranks for additive selections", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplicationPeriod.findUniqueOrThrow.mockResolvedValue(period)
    handle.committeeApplication.create.mockResolvedValue(storedApplication)

    const submitted = await repository.create(handle, {
      ...application,
      groupSelections: [
        {
          id: selection.id,
          applicationGroupId: "additive",
          rank: null,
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
