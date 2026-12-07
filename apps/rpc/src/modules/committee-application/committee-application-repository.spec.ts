import type { DBHandle } from "@dotkomonline/db"
import { describe, expect, it } from "vitest"
import { mockDeep } from "vitest-mock-extended"
import { getCommitteeApplicationRepository } from "./committee-application-repository"

import { getCommitteeApplicationService } from "./committee-application-service"

const service = getCommitteeApplicationService(getCommitteeApplicationRepository())
const currentTime = new Date("2026-10-06T12:00:00Z")
const period = {
  id: "period",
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

describe("committee application read views", () => {
  it("returns actual participation IDs and policy for the open period", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplicationPeriod.findFirst.mockResolvedValue({
      ...period,
      groups: [group],
    } as never)

    const result = await service.findOpenPeriod(handle)

    expect(result?.groups).toEqual([
      {
        id: group.id,
        name: "Dotkom",
        type: "EXCLUSIVE",
        description: group.group.description,
        imageUrl: null,
      },
    ])

    expect(result?.applicationsCloseAt).toEqual(period.applicationsCloseAt)
  })

  it("returns null when there is no open period", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplicationPeriod.findFirst.mockResolvedValue(null)

    await expect(service.findOpenPeriod(handle)).resolves.toBeNull()
  })

  it("hides draft interview assignments from the applicant", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplication.findFirst.mockResolvedValue(application as never)

    const result = await service.findApplicantView(handle, "user")

    expect(result?.groups[0].interview).toBeNull()

    expect(result?.aboutMe).toBe(application.aboutMe)

    expect(result?.availabilityBlocks).toHaveLength(1)
  })

  it("reveals interviews immediately when the schedule is published", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplication.findFirst.mockResolvedValue({
      ...application,
      applicationPeriod: {
        ...period,
        interviewsPublishedAt: currentTime,
      },
    } as never)

    const result = await service.findApplicantView(handle, "user", period.id)

    expect(result?.groups[0].interview).toEqual({
      id: interview.id,
      startsAt: interview.startsAt,
      endsAt: interview.endsAt,
      locationName: interviewBlock.locationName,
      locationUrl: interviewBlock.locationUrl,
    })

    expect(handle.committeeApplication.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: "user",
          applicationPeriodId: period.id,
          applicationPeriod: {
            isDraft: false,
          },
        },
      })
    )
  })

  it("retrieves the applications and groups used for matching", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplicationPeriod.findUnique.mockResolvedValue({
      ...period,
      applications: [application],
      groups: [
        {
          ...group,
          interviewBlocks: [interviewBlock],
        },
      ],
    } as never)

    const result = await getCommitteeApplicationRepository().findInterviewMatchingInput(handle, period.id)

    expect(result?.applications[0].groupSelections[0].id).toBe(selection.id)

    expect(result?.groups[0].id).toBe(group.id)
  })

  it("returns null matching input when the application period does not exist", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplicationPeriod.findUnique.mockResolvedValue(null)

    await expect(
      getCommitteeApplicationRepository().findInterviewMatchingInput(handle, "missing-period")
    ).resolves.toBeNull()
  })
})

describe("committee application persistence", () => {
  it("preserves exclusive/additive policy when creating participating groups", async () => {
    const handle = mockDeep<DBHandle>()
    const configuration = [
      {
        groupId: "backlog",
        type: "ADDITIVE" as const,
        interviewDuration: "MINUTES_30" as const,
      },
    ]

    await getCommitteeApplicationRepository().createGroups(handle, period.id, configuration)

    expect(handle.committeeApplicationGroup.createMany).toHaveBeenCalledWith({
      data: [
        {
          ...configuration[0],
          applicationPeriodId: period.id,
        },
      ],
    })
  })

  it("persists null ranks for additive selections", async () => {
    const handle = mockDeep<DBHandle>()

    handle.committeeApplication.create.mockResolvedValue(application as never)

    await getCommitteeApplicationRepository().submitApplication(handle, "user", {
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

    expect(handle.committeeApplication.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          groupSelections: {
            createMany: {
              data: [
                {
                  applicationGroupId: "additive",
                  rank: null,
                },
              ],
            },
          },
        }),
      })
    )
  })
})
