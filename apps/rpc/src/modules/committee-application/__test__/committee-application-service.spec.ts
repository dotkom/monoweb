import type { UserRepository } from "../../user/user-repository"
import type { User } from "../../user/user"
import type { DBHandle } from "@dotkomonline/db"
import type { EmailService } from "../../email/email-service"
import { emails } from "../../email/email-template"
import { GroupPreferredDisplayNameSchema, type Group } from "../../group/group"
import type { GroupRepository } from "../../group/group-repository"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mockDeep } from "vitest-mock-extended"
import { FailedPreconditionError, IllegalStateError, InvalidArgumentError, NotFoundError } from "../../../error"
import type {
  CommitteeApplication,
  CommitteeApplicationGroupStatus,
  CommitteeApplicationInterview,
  CommitteeApplicationPeriod,
  CommitteeApplicationPeriodUpdate,
  CommitteeApplicationSubmit,
} from "../committee-application"
import { CommitteeApplicationInterviewMatchingInputSchema } from "../matcher/committee-application-interview-matching"
import type { CommitteeApplicationRepository } from "../committee-application-repository"
import { getCommitteeApplicationService } from "../committee-application-service"

const openTime = new Date("2026-10-06T12:00:00Z")
const closedTime = new Date("2026-10-11T23:00:00Z")
const period: CommitteeApplicationPeriod = {
  id: "period",
  organizerIds: ["organizer", "other-organizer"],
  name: "Komitéopptak",
  createdAt: openTime,
  updatedAt: openTime,
  isDraft: false,
  isAcceptingApplications: true,
  applicationsOpenAt: new Date("2026-10-01T12:00:00Z"),
  applicationsCloseAt: new Date("2026-10-11T20:00:00Z"),
  interviewsStartDate: new Date("2026-10-12T07:00:00Z"),
  interviewsEndDate: new Date("2026-10-15T15:00:00Z"),
  interviewsPublishedAt: null,
  interviewsStartTime: "09:00",
  interviewsEndTime: "17:00",
}
const groups: CommitteeApplicationGroupStatus[] = [
  {
    id: "exclusive",
    groupId: "dotkom",
    applicationPeriodId: period.id,
    createdAt: openTime,
    updatedAt: openTime,
    type: "EXCLUSIVE",
    interviewDuration: "MINUTES_30",
    representativeIds: ["leader"],
    interviewBlockCount: 1,
    interviewBlocksUpdatedAt: openTime,
    hasAllValidRooms: true,
    interviewMinutes: 480,
  },
  {
    id: "additive",
    groupId: "backlog",
    applicationPeriodId: period.id,
    createdAt: openTime,
    updatedAt: openTime,
    type: "ADDITIVE",
    interviewDuration: "MINUTES_30",
    representativeIds: ["leader"],
    interviewBlockCount: 1,
    interviewBlocksUpdatedAt: openTime,
    hasAllValidRooms: true,
    interviewMinutes: 480,
  },
]
const submission: CommitteeApplicationSubmit = {
  applicationPeriodId: period.id,
  aboutMe: "I would like to join",
  studyYear: 2,
  groupSelections: [
    {
      applicationGroupId: "exclusive",
      rank: 1,
    },
    {
      applicationGroupId: "additive",
      rank: null,
    },
  ],
  interviewAvailability: [
    {
      startsAt: new Date("2026-10-12T07:00:00Z"),
      endsAt: new Date("2026-10-12T15:00:00Z"),
    },
  ],
}
const application: CommitteeApplication = {
  id: "application",
  createdAt: openTime,
  updatedAt: openTime,
  userId: "user",
  applicationPeriodId: period.id,
  aboutMe: submission.aboutMe,
  studyYear: submission.studyYear,
  groupSelections: submission.groupSelections.map((selection, selectionIndex) => {
    return {
      ...selection,
      id: `selection-${selectionIndex}`,
    }
  }),
  availabilityBlocks: submission.interviewAvailability,
}
const input = CommitteeApplicationInterviewMatchingInputSchema.parse({
  publicationReferenceTime: closedTime,
  applications: [
    {
      id: application.id,
    },
  ],
  groups,
  groupSelections: application.groupSelections.map((selection) => ({
    ...selection,
    applicationId: application.id,
  })),
  availabilityBlocks: application.availabilityBlocks.map((block) => ({
    ...block,
    applicationId: application.id,
  })),
  interviewBlocks: groups.map((group) => {
    return {
      id: `block-${group.id}`,
      applicationGroupId: group.id,
      startsAt: new Date("2026-10-12T07:00:00Z"),
      endsAt: new Date("2026-10-12T15:00:00Z"),
      locationName: "Room",
    }
  }),
})
const interview = {
  id: "interview",
  createdAt: closedTime,
  updatedAt: closedTime,
  groupSelectionId: "selection-0",
  applicationGroupId: "exclusive",
  interviewBlockId: "block-exclusive",
  startsAt: new Date("2026-10-12T10:00:00Z"),
  endsAt: new Date("2026-10-12T10:30:00Z"),
} satisfies CommitteeApplicationInterview
const ORGANIZER = { userId: "organizer", groupIds: [] }
const placement = {
  interviewBlockId: interview.interviewBlockId,
  startsAt: interview.startsAt,
  endsAt: interview.endsAt,
}
const handle = mockDeep<DBHandle>()

const groupsWithBlocks = groups.map((group, index) => ({
  ...group,
  interviewBlocks: [
    {
      ...input.interviewBlocks[index],
      createdAt: openTime,
      updatedAt: openTime,
      locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
    },
  ],
}))

const otherApplication = {
  ...application,
  id: "other-application",
  groupSelections: [
    {
      ...application.groupSelections[0],
      id: "other-selection",
    },
  ],
  availabilityBlocks: [],
}

function setup() {
  const repository = mockDeep<CommitteeApplicationRepository>()
  const userRepository = mockDeep<UserRepository>()
  const groupRepository = mockDeep<GroupRepository>()
  userRepository.findById.mockResolvedValue(mockDeep<User>())
  groupRepository.findActiveGroupMembership.mockResolvedValue({ roles: [] } as never)
  repository.createGroups.mockImplementation(async (_handle, _applicationPeriodId, createdGroups) =>
    createdGroups.map((group) => ({
      id: `${group.groupId}-application-group`,
      groupId: group.groupId,
    }))
  )

  repository.findPeriodById.mockResolvedValue(period)

  repository.findManyGroupsByPeriodId.mockResolvedValue(groups)

  repository.findById.mockResolvedValue(application)

  repository.create.mockResolvedValue(application)

  repository.update.mockResolvedValue(application)

  repository.findManyByPeriodId.mockResolvedValue([application])
  repository.findManyGroupsWithInterviewBlocksByPeriodId.mockResolvedValue(groupsWithBlocks)

  repository.findManyInterviewsByPeriodId.mockResolvedValue([])

  repository.findManyWithInterviewsByPeriodId.mockResolvedValue([])
  repository.findManyUsersByIds.mockResolvedValue([])
  repository.findManyGroupsWithDetailsByPeriodId.mockResolvedValue([])

  repository.findByGroupSelectionId.mockResolvedValue(application)

  repository.findInterviewById.mockResolvedValue(interview)

  repository.findGroupById.mockResolvedValue(groups[0])

  repository.findInterviewBlockById.mockResolvedValue(null)

  repository.createInterview.mockResolvedValue(interview)

  repository.updateInterview.mockResolvedValue(interview)

  const matcher = vi.fn().mockResolvedValue({
    interviews: [interview],
  })
  const emailService = mockDeep<EmailService>()

  return {
    repository,
    matcher,
    emailService,
    service: getCommitteeApplicationService(
      repository,
      userRepository,
      groupRepository,
      matcher,
      emailService,
      "http://localhost:3000"
    ),
    groupRepository,
  }
}

beforeEach(() => {
  vi.useFakeTimers()

  vi.setSystemTime(openTime)
})

afterEach(() => {
  vi.useRealTimers()
})

describe("applications", () => {
  it("accepts exactly three contiguous exclusive choices", async () => {
    const { service, repository } = setup()
    const exclusiveGroups = Array.from({ length: 3 }, (_, groupIndex) => {
      return {
        ...groups[0],
        id: `exclusive-${groupIndex}`,
      }
    })

    repository.findManyGroupsByPeriodId.mockResolvedValue(exclusiveGroups)

    await expect(
      service.submitApplication(handle, "user", {
        ...submission,
        groupSelections: exclusiveGroups.map((group, groupIndex) => {
          return {
            applicationGroupId: group.id,
            rank: groupIndex + 1,
          }
        }),
      })
    ).resolves.toEqual(application)
  })

  it("rejects submissions before opening and accepts the opening instant", async () => {
    const { service, repository } = setup()

    vi.setSystemTime(new Date(period.applicationsOpenAt.getTime() - 1))

    await expect(service.submitApplication(handle, "user", submission)).rejects.toThrow(FailedPreconditionError)

    expect(repository.create).not.toHaveBeenCalled()

    vi.setSystemTime(period.applicationsOpenAt)

    await expect(service.submitApplication(handle, "user", submission)).resolves.toEqual(application)
  })

  it("submits ranked exclusive and unranked additive selections", async () => {
    const { service, repository } = setup()
    repository.findPeriodById.mockResolvedValue({ ...period, organizerIds: ["organizer"] })

    await expect(service.submitApplication(handle, "user", submission)).resolves.toEqual(application)

    expect(repository.create).toHaveBeenCalledWith(
      handle,
      expect.objectContaining({
        userId: "user",
        applicationPeriodId: period.id,
        groupSelections: submission.groupSelections.map((selection) => expect.objectContaining(selection)),
        availabilityBlocks: submission.interviewAvailability.map((block) => expect.objectContaining(block)),
      })
    )
  })

  it("updates the owner's submitted application before the deadline", async () => {
    const { service, repository } = setup()
    const update = {
      ...submission,
      aboutMe: "Updated application",
    }

    await service.updateApplication(handle, "user", application.id, update)

    expect(repository.update).toHaveBeenCalledWith(
      handle,
      expect.objectContaining({
        id: application.id,
        applicationPeriodId: period.id,
        aboutMe: update.aboutMe,
      })
    )
  })

  it("rejects another user's update", async () => {
    const { service, repository } = setup()

    await expect(service.updateApplication(handle, "another-user", application.id, submission)).rejects.toThrow(
      NotFoundError
    )

    expect(repository.update).not.toHaveBeenCalled()
  })

  it.each(["submit", "update"])("rejects %s exactly at the deadline", async (action) => {
    vi.setSystemTime(period.applicationsCloseAt)

    const { service, repository } = setup()
    let operation: Promise<CommitteeApplication>

    if (action === "update") {
      operation = service.updateApplication(handle, "user", application.id, submission)
    } else {
      operation = service.submitApplication(handle, "user", submission)
    }

    await expect(operation).rejects.toThrow(FailedPreconditionError)

    expect(repository.create).not.toHaveBeenCalled()

    expect(repository.update).not.toHaveBeenCalled()
  })

  it.each([
    [
      {
        applicationGroupId: "exclusive",
        rank: null,
      },
    ],
    [
      {
        applicationGroupId: "additive",
        rank: 1,
      },
    ],
    [
      {
        applicationGroupId: "exclusive",
        rank: 2,
      },
    ],
    [
      {
        applicationGroupId: "missing",
        rank: 1,
      },
    ],
    [
      {
        applicationGroupId: "exclusive",
        rank: 1,
      },
      {
        applicationGroupId: "exclusive",
        rank: 2,
      },
    ],
  ])("rejects invalid selection policies and ranks: %j", async (...selections) => {
    const { service, repository } = setup()

    await expect(
      service.submitApplication(handle, "user", {
        ...submission,
        groupSelections: selections,
      })
    ).rejects.toThrow(InvalidArgumentError)

    expect(repository.create).not.toHaveBeenCalled()
  })

  it("rejects more than three exclusive selections", async () => {
    const { service, repository } = setup()

    repository.findManyGroupsByPeriodId.mockResolvedValue(
      Array.from(
        {
          length: 4,
        },
        (_, groupIndex) => {
          return {
            ...groups[0],
            id: `exclusive-${groupIndex}`,
          }
        }
      )
    )

    await expect(
      service.submitApplication(handle, "user", {
        ...submission,
        groupSelections: Array.from(
          {
            length: 4,
          },
          (_, groupIndex) => {
            return {
              applicationGroupId: `exclusive-${groupIndex}`,
              rank: groupIndex + 1,
            }
          }
        ),
      })
    ).rejects.toThrow(InvalidArgumentError)
  })

  it("rejects availability outside the period's interview hours", async () => {
    const { service } = setup()

    await expect(
      service.submitApplication(handle, "user", {
        ...submission,
        interviewAvailability: [
          {
            startsAt: new Date("2026-10-12T06:00:00Z"),
            endsAt: new Date("2026-10-12T08:00:00Z"),
          },
        ],
      })
    ).rejects.toThrow(InvalidArgumentError)
  })

  it("accepts configured evening hours and rejects intervals beyond them", async () => {
    const { service, repository } = setup()

    repository.findPeriodById.mockResolvedValue({
      ...period,
      interviewsStartTime: "18:00",
      interviewsEndTime: "23:30",
    })

    const evening = {
      startsAt: new Date("2026-10-13T16:00:00Z"),
      endsAt: new Date("2026-10-13T21:30:00Z"),
    }

    await expect(
      service.submitApplication(handle, "user", {
        ...submission,
        interviewAvailability: [evening],
      })
    ).resolves.toEqual(application)

    await expect(
      service.submitApplication(handle, "user", {
        ...submission,
        interviewAvailability: [
          {
            ...evening,
            endsAt: new Date("2026-10-13T21:31:00Z"),
          },
        ],
      })
    ).rejects.toThrow(InvalidArgumentError)
  })

  it.each([
    {
      isDraft: true,
    },
    {
      isAcceptingApplications: false,
    },
    {
      interviewsPublishedAt: openTime,
    },
  ])("rejects application changes for an unavailable period: %j", async (state) => {
    const { service, repository } = setup()

    repository.findPeriodById.mockResolvedValue({
      ...period,
      ...state,
    })

    await expect(service.updateApplication(handle, "user", application.id, submission)).rejects.toThrow(
      FailedPreconditionError
    )
  })
})

describe("participating group status", () => {
  it("summarizes interview time and distinguishes configured, invalid, and missing rooms", async () => {
    const { service, repository } = setup()
    const interviewBlock = {
      id: "first-block",
      applicationGroupId: groups[0].id,
      createdAt: openTime,
      updatedAt: closedTime,
      startsAt: new Date("2026-10-12T07:00:00Z"),
      endsAt: new Date("2026-10-12T08:00:00Z"),
      locationName: "Room",
      locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
    }

    repository.findManyGroupsWithInterviewBlocksByPeriodId.mockResolvedValue([
      {
        ...groups[0],
        interviewBlocks: [
          interviewBlock,
          {
            ...interviewBlock,
            id: "second-block",
            updatedAt: openTime,
            startsAt: new Date("2026-10-12T08:00:00Z"),
            endsAt: new Date("2026-10-12T08:30:00Z"),
          },
        ],
      },
      {
        ...groups[1],
        interviewBlocks: [
          {
            ...interviewBlock,
            locationUrl: "",
          },
        ],
      },
      {
        ...groups[1],
        id: "unconfigured",
        interviewBlocks: [],
      },
    ])

    const statuses = await service.findManyGroupsByPeriodId(handle, period.id)

    expect(statuses).toMatchObject([
      {
        id: groups[0].id,
        interviewBlockCount: 2,
        interviewBlocksUpdatedAt: closedTime,
        interviewMinutes: 90,
        hasAllValidRooms: true,
      },
      {
        id: groups[1].id,
        interviewBlockCount: 1,
        interviewMinutes: 60,
        hasAllValidRooms: false,
      },
      {
        id: "unconfigured",
        interviewBlockCount: 0,
        interviewBlocksUpdatedAt: null,
        interviewMinutes: 0,
        hasAllValidRooms: false,
      },
    ])
  })
})

describe("period configuration", () => {
  it("rejects duplicate participating groups before creating a period", async () => {
    const { service, repository } = setup()

    await expect(
      service.createPeriod(
        handle,
        {
          organizerIds: ["organizer", "other-organizer"],
          applicationPeriod: period,
          groups: [groups[0], groups[0]],
        },
        "organizer"
      )
    ).rejects.toThrow(InvalidArgumentError)

    expect(repository.createPeriod).not.toHaveBeenCalled()
  })

  it.each([
    {
      interviewsStartDate: new Date("2026-10-16"),
    },
    {
      interviewsStartDate: new Date("2026-10-11"),
    },
  ])("rejects reversed interview days or interviews before applications close: %j", async (configuration) => {
    const { service, repository } = setup()

    await expect(
      service.createPeriod(
        handle,
        {
          organizerIds: ["organizer", "other-organizer"],
          applicationPeriod: {
            ...period,
            ...configuration,
          },
          groups,
        },
        "organizer"
      )
    ).rejects.toThrow(InvalidArgumentError)

    expect(repository.createPeriod).not.toHaveBeenCalled()
  })

  it("rejects narrower hours around applicant availability even when committees have no blocks", async () => {
    const { service, repository } = setup()

    repository.findManyGroupsWithInterviewBlocksByPeriodId.mockResolvedValue(
      groups.map((group) => ({ ...group, interviewBlocks: [] }))
    )

    await expect(
      service.updatePeriod(handle, period.id, {
        applicationPeriod: {
          interviewsStartTime: "10:00",
        },
      })
    ).rejects.toThrow(FailedPreconditionError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
    expect(repository.updatePeriod).not.toHaveBeenCalled()
  })

  it.each<CommitteeApplicationPeriodUpdate>([
    {
      applicationPeriod: {
        name: "New name",
      },
    },
    {
      applicationPeriod: {},
    },
    {
      applicationPeriod: period,
      groups: groups.toReversed(),
    },
  ])("preserves the draft schedule when scheduling inputs are unchanged: %j", async (configuration) => {
    const { service, repository } = setup()

    await service.updatePeriod(handle, period.id, configuration)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()

    expect(repository.findManyByPeriodId).not.toHaveBeenCalled()

    expect(repository.updateGroup).not.toHaveBeenCalled()

    expect(repository.updatePeriod).toHaveBeenCalledOnce()
  })

  it.each<CommitteeApplicationPeriodUpdate>([
    {
      applicationPeriod: {
        interviewsEndDate: new Date("2026-10-16T00:00:00Z"),
      },
    },
    {
      applicationPeriod: {
        interviewsStartTime: "08:00",
      },
    },
    {
      applicationPeriod: {
        applicationsCloseAt: new Date("2026-10-11T19:00:00Z"),
      },
    },
    {
      applicationPeriod: {},
      groups: [groups[0]],
    },
    {
      applicationPeriod: {},
      groups: [
        ...groups,
        {
          groupId: "new-group",
          type: "ADDITIVE",
          interviewDuration: "MINUTES_30",
          representativeIds: ["leader"],
        },
      ],
    },
  ])("clears the draft schedule when scheduling inputs change: %j", async (configuration) => {
    const { service, repository } = setup()

    repository.findManyByPeriodId.mockResolvedValue([])

    await service.updatePeriod(handle, period.id, configuration)

    expect(repository.deleteInterviewsByPeriodId).toHaveBeenCalledWith(handle, period.id)
  })

  it.each(["09:00", "08:59"])("rejects an end time of %s at or before the start", async (interviewsEndTime) => {
    const { service } = setup()

    await expect(
      service.createPeriod(
        handle,
        {
          organizerIds: ["organizer", "other-organizer"],
          applicationPeriod: {
            ...period,
            interviewsEndTime,
          },
          groups,
        },
        "organizer"
      )
    ).rejects.toThrow(InvalidArgumentError)
  })

  it("rejects narrowing the hours around existing interview blocks", async () => {
    const { service, repository } = setup()

    repository.findManyByPeriodId.mockResolvedValue([{ ...application, availabilityBlocks: [] }])

    await expect(
      service.updatePeriod(handle, period.id, {
        applicationPeriod: {
          interviewsStartTime: "10:00",
        },
      })
    ).rejects.toThrow(FailedPreconditionError)

    expect(repository.updatePeriod).not.toHaveBeenCalled()
  })

  it("defaults organizers to the creator and accepts several appointed organizers", async () => {
    const { service, repository } = setup()
    repository.createPeriod.mockResolvedValue(period)
    const draft = { applicationPeriod: { ...period, isDraft: true }, groups }

    await service.createPeriod(handle, draft, "organizer")
    expect(repository.createPeriod).toHaveBeenCalledWith(handle, expect.objectContaining({ isDraft: true }), [
      "organizer",
    ])
    await service.createPeriod(handle, { applicationPeriod: period, groups }, "organizer")
    expect(repository.createPeriod).toHaveBeenLastCalledWith(handle, expect.anything(), ["organizer"])
    await expect(service.createPeriod(handle, { ...draft, organizerIds: [] }, "organizer")).rejects.toThrow(
      InvalidArgumentError
    )
    await service.createPeriod(handle, { ...draft, organizerIds: ["organizer", "other-user"] }, "organizer")

    expect(repository.createPeriod).toHaveBeenLastCalledWith(handle, expect.anything(), ["organizer", "other-user"])
  })

  it("replaces the organizer set after publication", async () => {
    const { service, repository } = setup()
    repository.findPeriodById.mockResolvedValue({ ...period, interviewsPublishedAt: closedTime })
    await service.updatePeriod(handle, period.id, {
      organizerIds: ["organizer", "replacement"],
      applicationPeriod: {},
    })
    expect(repository.updatePeriod).toHaveBeenCalledWith(handle, period.id, {}, ["organizer", "replacement"])
    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()

    await service.updatePeriod(handle, period.id, {
      organizerIds: ["appointed", "other-organizer"],
      applicationPeriod: {},
    })
    expect(repository.updatePeriod).toHaveBeenLastCalledWith(handle, period.id, {}, ["appointed", "other-organizer"])

    await service.updatePeriod(handle, period.id, { organizerIds: ["organizer"], applicationPeriod: {} })
    expect(repository.updatePeriod).toHaveBeenLastCalledWith(handle, period.id, {}, ["organizer"])
  })

  it("appoints organizers other than the creator", async () => {
    const { service, repository } = setup()
    repository.createPeriod.mockResolvedValue(period)
    const draft = { applicationPeriod: { ...period, isDraft: true }, groups }

    await service.createPeriod(handle, { ...draft, organizerIds: ["appointed"] }, "creator")

    expect(repository.createPeriod).toHaveBeenCalledWith(handle, expect.objectContaining({ isDraft: true }), [
      "appointed",
    ])
  })

  it("rejects representatives who are not active members of the committee", async () => {
    const { service, groupRepository } = setup()
    groupRepository.findActiveGroupMembership.mockResolvedValue(null)

    await expect(
      service.createPeriod(
        handle,
        {
          organizerIds: ["organizer"],
          applicationPeriod: period,
          groups,
        },
        "organizer"
      )
    ).rejects.toThrow(InvalidArgumentError)
  })

  it("updates representatives without clearing the draft schedule", async () => {
    const { service, repository } = setup()

    await service.updatePeriod(handle, period.id, {
      applicationPeriod: {},
      groups: groups.map((group) => ({
        groupId: group.groupId,
        type: group.type,
        interviewDuration: group.interviewDuration,
        representativeIds: ["other-member"],
      })),
    })

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
    expect(repository.updateGroup).not.toHaveBeenCalled()
    expect(repository.replaceGroupRepresentatives).toHaveBeenCalledWith(handle, groups[0].id, ["other-member"])
  })

  it("creates the period and typed participating groups in one action", async () => {
    const { service, repository } = setup()

    repository.createPeriod.mockResolvedValue(period)

    await service.createPeriod(
      handle,
      {
        organizerIds: ["organizer", "other-organizer"],
        applicationPeriod: period,
        groups,
      },
      "organizer"
    )

    expect(repository.createGroups).toHaveBeenCalledWith(
      handle,
      period.id,
      groups.map((group) => ({
        groupId: group.groupId,
        type: group.type,
        interviewDuration: group.interviewDuration,
      }))
    )
    expect(repository.replaceGroupRepresentatives).toHaveBeenCalledWith(
      handle,
      `${groups[0].groupId}-application-group`,
      groups[0].representativeIds
    )
  })

  it("updates existing group duration and clears the stale draft schedule", async () => {
    const { service, repository } = setup()

    await service.updatePeriod(handle, period.id, {
      applicationPeriod: {},
      groups: groups.map((group) => {
        return {
          groupId: group.groupId,
          type: group.type,
          interviewDuration: "MINUTES_20",
          representativeIds: group.representativeIds,
        }
      }),
    })

    expect(repository.updateGroup).toHaveBeenCalledWith(
      handle,
      groups[0].id,
      expect.objectContaining({
        interviewDuration: "MINUTES_20",
      })
    )

    expect(repository.deleteInterviewsByPeriodId).toHaveBeenCalledWith(handle, period.id)
  })

  it("prevents removing a group that already has applicants", async () => {
    const { service, repository } = setup()

    await expect(
      service.updatePeriod(handle, period.id, {
        applicationPeriod: {},
        groups: [groups[1]],
      })
    ).rejects.toThrow(FailedPreconditionError)

    expect(repository.deleteGroups).not.toHaveBeenCalled()
  })

  it("accepts a single interview day and rejects reversed application dates", async () => {
    const { service, repository } = setup()

    repository.createPeriod.mockResolvedValue(period)

    await service.createPeriod(
      handle,
      {
        organizerIds: ["organizer", "other-organizer"],
        applicationPeriod: {
          ...period,
          interviewsEndDate: new Date("2026-10-12T15:00:00Z"),
        },
        groups,
      },
      "organizer"
    )

    await expect(
      service.createPeriod(
        handle,
        {
          organizerIds: ["organizer", "other-organizer"],
          applicationPeriod: {
            ...period,
            applicationsOpenAt: period.applicationsCloseAt,
          },
          groups,
        },
        "organizer"
      )
    ).rejects.toThrow(InvalidArgumentError)
  })
})

describe("interview block configuration", () => {
  const block = {
    ...groupsWithBlocks[0].interviewBlocks[0],
    locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
  }

  it.each([
    [new Date(period.applicationsCloseAt.getTime() - 1), true],
    [period.applicationsCloseAt, false],
  ])("locks block edits at the application deadline: %s", async (currentTime, isAccepted) => {
    const { service, repository } = setup()

    vi.setSystemTime(currentTime)

    repository.findManyInterviewBlocksByGroupId.mockResolvedValue([])

    const update = service.setInterviewBlocks(handle, groups[0].id, {
      interviewDuration: "MINUTES_30",
      interviewBlocks: [block],
    })

    if (isAccepted) {
      await expect(update).resolves.toEqual([])
    } else {
      await expect(update).rejects.toThrow(FailedPreconditionError)

      expect(repository.deleteInterviewBlocksExcept).not.toHaveBeenCalled()
      expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
    }
  })

  it.each([
    [block, block],
    [{ ...block, startsAt: new Date("2026-10-12T06:59:59Z") }],
  ])("rejects duplicate IDs or out-of-window blocks before replacing saved data: %j", async (...blocks) => {
    const { service, repository } = setup()

    await expect(
      service.setInterviewBlocks(handle, groups[0].id, {
        interviewDuration: "MINUTES_30",
        interviewBlocks: blocks,
      })
    ).rejects.toThrow(InvalidArgumentError)

    expect(repository.deleteInterviewBlocksExcept).not.toHaveBeenCalled()
    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("rejects taking over another committee's block ID", async () => {
    const { service, repository } = setup()

    repository.findInterviewBlockById.mockResolvedValue({
      ...block,
      applicationGroupId: "additive",
      createdAt: openTime,
      updatedAt: openTime,
    })

    await expect(
      service.setInterviewBlocks(handle, groups[0].id, {
        interviewDuration: "MINUTES_30",
        interviewBlocks: [block],
      })
    ).rejects.toThrow(InvalidArgumentError)

    expect(repository.deleteInterviewBlocksExcept).not.toHaveBeenCalled()
    expect(repository.updateGroup).not.toHaveBeenCalled()
  })
})

describe("interview publication", () => {
  beforeEach(() => {
    vi.setSystemTime(closedTime)
  })

  it("saves an unchanged proposal after rechecking its inputs", async () => {
    const { service, repository } = setup()
    const proposal = await service.generateInterviews(handle, period.id)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()

    await service.saveGeneratedInterviews(handle, period.id, proposal)

    expect(repository.createManyInterviews).toHaveBeenCalledWith(handle, period.id, [interview])
  })

  it("rejects saving a proposal after a committee changes its interview duration", async () => {
    const { service, repository } = setup()
    const proposal = await service.generateInterviews(handle, period.id)

    repository.findManyGroupsWithInterviewBlocksByPeriodId.mockResolvedValue(
      groupsWithBlocks.map((group) => ({ ...group, interviewDuration: "MINUTES_20" }))
    )

    await expect(service.saveGeneratedInterviews(handle, period.id, proposal)).rejects.toThrow(FailedPreconditionError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("accepts unchanged input returned in a different database order", async () => {
    const { service, repository } = setup()
    const proposal = await service.generateInterviews(handle, period.id)

    repository.findManyGroupsWithInterviewBlocksByPeriodId.mockResolvedValue(groupsWithBlocks.toReversed())
    repository.findManyByPeriodId.mockResolvedValue([
      { ...application, groupSelections: application.groupSelections.toReversed() },
    ])

    await service.saveGeneratedInterviews(handle, period.id, proposal)

    expect(repository.createManyInterviews).toHaveBeenCalledWith(handle, period.id, [interview])
  })

  it("rejects a proposal after the period configuration changes", async () => {
    const { service, repository } = setup()
    const proposal = await service.generateInterviews(handle, period.id)

    repository.findPeriodById.mockResolvedValue({
      ...period,
      updatedAt: closedTime,
    })

    await expect(service.saveGeneratedInterviews(handle, period.id, proposal)).rejects.toThrow(FailedPreconditionError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("does not overwrite individual corrections made while matching was running", async () => {
    const { service, repository } = setup()
    const proposal = await service.generateInterviews(handle, period.id)

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])

    await expect(service.saveGeneratedInterviews(handle, period.id, proposal)).rejects.toThrow(FailedPreconditionError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("rejects a proposal that became a past interview while the solver was running", async () => {
    const { service, repository } = setup()
    const proposal = await service.generateInterviews(handle, period.id)

    vi.setSystemTime(new Date(interview.startsAt.getTime() + 1))

    await expect(service.saveGeneratedInterviews(handle, period.id, proposal)).rejects.toThrow(InvalidArgumentError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("requires a fresh draft when a better preparation-time schedule exists at publication", async () => {
    const { service, repository, matcher } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])
    matcher.mockResolvedValue({
      interviews: [
        { ...interview, startsAt: new Date("2026-10-12T11:00:00Z"), endsAt: new Date("2026-10-12T11:30:00Z") },
      ],
    })

    await expect(service.prepareInterviewPublication(handle, period.id)).rejects.toThrow(FailedPreconditionError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("rechecks that the draft has not changed between publication preparation and confirmation", async () => {
    const { service, repository } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])

    const proposal = await service.prepareInterviewPublication(handle, period.id)

    repository.findManyInterviewsByPeriodId.mockResolvedValue([])

    await expect(service.confirmInterviews(handle, period.id, proposal)).rejects.toThrow(FailedPreconditionError)

    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("publishes the reviewed draft when the solver chooses an equally optimal room", async () => {
    const { service, repository, matcher } = setup()
    const otherBlock = { ...groupsWithBlocks[0].interviewBlocks[0], id: "other-block", locationName: "Other room" }

    repository.findManyGroupsWithInterviewBlocksByPeriodId.mockResolvedValue([
      {
        ...groupsWithBlocks[0],
        interviewBlocks: [...groupsWithBlocks[0].interviewBlocks, otherBlock],
      },
      groupsWithBlocks[1],
    ])
    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])
    matcher.mockResolvedValue({ interviews: [{ ...interview, interviewBlockId: otherBlock.id }] })

    const proposal = await service.prepareInterviewPublication(handle, period.id)

    expect(proposal?.interviews).toEqual([interview])

    await service.confirmInterviews(handle, period.id, proposal)

    expect(repository.setInterviewsPublishedAt).toHaveBeenCalledWith(handle, period.id, closedTime)
    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("expires publication preparations instead of accepting a delayed confirmation", async () => {
    const { service, repository } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])

    const proposal = await service.prepareInterviewPublication(handle, period.id)

    vi.setSystemTime(new Date(closedTime.getTime() + 60_001))

    await expect(service.confirmInterviews(handle, period.id, proposal)).rejects.toThrow(FailedPreconditionError)

    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("uses one publication timestamp for scoring and the published record", async () => {
    const { service, repository } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])

    const proposal = await service.prepareInterviewPublication(handle, period.id)

    vi.setSystemTime(new Date(closedTime.getTime() + 2_000))

    await service.confirmInterviews(handle, period.id, proposal)

    expect(repository.setInterviewsPublishedAt).toHaveBeenCalledWith(handle, period.id, closedTime)
  })

  it("rejects a missing period without deleting its schedule", async () => {
    const { service, repository } = setup()

    repository.findPeriodById.mockResolvedValue(null)

    await expect(service.deletePeriod(handle, "missing-period")).rejects.toThrow(NotFoundError)

    expect(repository.deletePeriod).not.toHaveBeenCalled()
  })

  it("rejects a missing application period before calling the matcher", async () => {
    const { service, repository, matcher } = setup()

    repository.findPeriodById.mockResolvedValue(null)

    await expect(service.generateInterviews(handle, period.id)).rejects.toThrow(NotFoundError)

    expect(matcher).not.toHaveBeenCalled()
    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("rejects generation without a configured matcher", async () => {
    const { repository } = setup()
    const service = getCommitteeApplicationService(
      repository,
      mockDeep<UserRepository>(),
      mockDeep<GroupRepository>(),
      undefined,
      mockDeep<EmailService>(),
      "http://localhost:3000"
    )

    await expect(service.generateInterviews(handle, period.id)).rejects.toThrow(IllegalStateError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("rejects an invalid solver proposal without replacing the saved schedule", async () => {
    const { service, repository, matcher } = setup()

    matcher.mockResolvedValue({
      interviews: [
        {
          ...interview,
          interviewBlockId: "block-additive",
        },
      ],
    })

    await expect(service.generateInterviews(handle, period.id)).rejects.toThrow(InvalidArgumentError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })

  it("computes a proposal without taking a lock or writing a schedule", async () => {
    const { service, repository, matcher } = setup()

    const proposal = await service.generateInterviews(handle, period.id)

    expect(proposal.interviews).toEqual([interview])

    expect(repository.findManyByPeriodId).toHaveBeenCalledWith(handle, period.id)

    expect(matcher).toHaveBeenCalledWith(input)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()

    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("prevents matching while applicants can still edit", async () => {
    vi.setSystemTime(openTime)

    const { service, matcher } = setup()

    await expect(service.generateInterviews(handle, period.id)).rejects.toThrow(FailedPreconditionError)

    expect(matcher).not.toHaveBeenCalled()
  })

  it("confirms the existing schedule and publishes immediately", async () => {
    const { service, repository } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])

    repository.setInterviewsPublishedAt.mockResolvedValue({
      ...period,
      interviewsPublishedAt: closedTime,
    })

    const proposal = await service.prepareInterviewPublication(handle, period.id)

    await expect(service.confirmInterviews(handle, period.id, proposal)).resolves.toMatchObject({
      interviewsPublishedAt: closedTime,
    })

    expect(repository.setInterviewsPublishedAt).toHaveBeenCalledWith(handle, period.id, closedTime)
  })

  it("does not publish an empty schedule", async () => {
    const { service, repository } = setup()

    await expect(service.prepareInterviewPublication(handle, period.id)).rejects.toThrow(IllegalStateError)

    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("keeps the original publication time on repeated confirmation", async () => {
    const { service, repository } = setup()

    repository.findPeriodById.mockResolvedValue({
      ...period,
      interviewsPublishedAt: openTime,
    })

    await expect(service.confirmInterviews(handle, period.id, null)).resolves.toMatchObject({
      interviewsPublishedAt: openTime,
    })

    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("emails participating committees with their interview list", async () => {
    const { service, repository, groupRepository, emailService } = setup()

    repository.findManyWithInterviewsByPeriodId.mockResolvedValue([
      {
        ...application,
        groupSelections: [
          {
            ...application.groupSelections[0],
            interview,
          },
          {
            ...application.groupSelections[1],
            interview: null,
          },
        ],
      },
    ])
    repository.findManyUsersByIds.mockResolvedValue([
      {
        id: "user",
        name: "Ola Nordmann",
        imageUrl: null,
        email: "ola@example.com",
        phone: "+47 123 45 678",
      },
    ])
    repository.findManyGroupsWithDetailsByPeriodId.mockResolvedValue(
      groupsWithBlocks.map((group) => ({
        ...group,
        group: {
          slug: group.groupId,
          abbreviation: group.groupId === "dotkom" ? "Dotkom" : "Backlog",
        },
      })) as never
    )
    groupRepository.findManyBySlugs.mockResolvedValue([
      {
        slug: "dotkom",
        abbreviation: "Dotkom",
        name: null,
        preferredDisplayName: GroupPreferredDisplayNameSchema.enum.ABBREVIATION,
        email: "dotkom@online.ntnu.no",
      },
      {
        slug: "backlog",
        abbreviation: "Backlog",
        name: null,
        preferredDisplayName: GroupPreferredDisplayNameSchema.enum.ABBREVIATION,
        email: "backlog@online.ntnu.no",
      },
    ] as Group[])

    await service.notifyCommitteesOfPublishedInterviews(handle, period.id)

    expect(emailService.send).toHaveBeenCalledTimes(2)
    expect(emailService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["dotkom@online.ntnu.no"],
        definition: emails.COMMITTEE_APPLICATION_INTERVIEWS,
        data: expect.objectContaining({
          groupName: "Dotkom",
          periodName: period.name,
          applicantCountLabel: "1 søker",
          interviewsUrl: `http://localhost:3000/admin/opptak/${period.id}/intervjuer/exclusive`,
          interviews: [
            expect.objectContaining({
              applicantName: "Ola Nordmann",
              phone: "+47 123 45 678",
              email: "ola@example.com",
              startsAt: interview.startsAt.toISOString(),
              locationName: "Room",
              locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
            }),
          ],
          unmatchedCountLabel: "0 søkere",
          hasUnmatchedApplicants: false,
          hasMatchedInterviews: true,
          unmatchedApplicants: [],
        }),
      })
    )
    expect(emailService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["backlog@online.ntnu.no"],
        data: expect.objectContaining({
          groupName: "Backlog",
          applicantCountLabel: "1 søker",
          interviewsUrl: `http://localhost:3000/admin/opptak/${period.id}/intervjuer/additive`,
          interviews: [],
          unmatchedCountLabel: "1 søker",
          hasUnmatchedApplicants: true,
          hasMatchedInterviews: false,
          unmatchedApplicants: [
            {
              applicantName: "Ola Nordmann",
              phone: "+47 123 45 678",
              email: "ola@example.com",
            },
          ],
        }),
      })
    )
  })

  it.each(["generate", "clear", "configuration", "blocks"])("prevents bulk %s after publication", async (action) => {
    const { service, repository } = setup()

    repository.findPeriodById.mockResolvedValue({
      ...period,
      interviewsPublishedAt: closedTime,
    })

    let operation: Promise<unknown>

    if (action === "generate") {
      operation = service.generateInterviews(handle, period.id)
    } else if (action === "clear") {
      operation = service.clearInterviews(handle, period.id)
    } else if (action === "configuration") {
      operation = service.updatePeriod(handle, period.id, {
        applicationPeriod: {
          isDraft: true,
        },
      })
    } else {
      operation = service.setInterviewBlocks(handle, groups[0].id, {
        interviewDuration: "MINUTES_30",
        interviewBlocks: [],
      })
    }

    await expect(operation).rejects.toThrow(IllegalStateError)

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()
  })
})

describe("individual interview corrections", () => {
  beforeEach(() => {
    vi.setSystemTime(closedTime)
  })

  it.each([
    ["2026-10-12T09:15:00Z", "2026-10-12T09:45:00Z", true],
    ["2026-10-12T09:15:00.001Z", "2026-10-12T09:45:00.001Z", false],
    ["2026-10-12T10:45:00Z", "2026-10-12T11:15:00Z", true],
    ["2026-10-12T10:44:59.999Z", "2026-10-12T11:14:59.999Z", false],
  ])("requires the full travel buffer before and after an interview: %s", async (startsAt, endsAt, isAccepted) => {
    const { service, repository } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([
      {
        ...interview,
        groupSelectionId: "selection-1",
        applicationGroupId: "additive",
        interviewBlockId: "block-additive",
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
      },
    ])

    const scheduling = service.scheduleInterview(handle, "selection-0", placement)

    if (isAccepted) {
      await expect(scheduling).resolves.toEqual(interview)
    } else {
      await expect(scheduling).rejects.toThrow(InvalidArgumentError)

      expect(repository.createInterview).not.toHaveBeenCalled()
    }
  })

  it.each([
    ["Room", "2026-10-12T10:00:00Z", "2026-10-12T10:30:00Z", false],
    ["Other room", "2026-10-12T10:00:00Z", "2026-10-12T10:30:00Z", true],
    ["Room", "2026-10-12T09:30:00Z", "2026-10-12T10:00:00Z", true],
    ["Room", "2026-10-12T10:30:00Z", "2026-10-12T11:00:00Z", true],
    ["Room", "2026-10-12T09:45:00Z", "2026-10-12T10:15:00Z", false],
    ["Room", "2026-10-12T10:15:00Z", "2026-10-12T10:45:00Z", false],
  ])("allows parallel rooms and adjoining slots while rejecting same-room overlaps: %s at %s", async (locationName, startsAt, endsAt, isAccepted) => {
    const { service, repository } = setup()
    const otherBlock = {
      ...groupsWithBlocks[0].interviewBlocks[0],
      id: "other-block",
      locationName,
    }

    repository.findManyGroupsWithInterviewBlocksByPeriodId.mockResolvedValue([
      {
        ...groupsWithBlocks[0],
        interviewBlocks: [...groupsWithBlocks[0].interviewBlocks, otherBlock],
      },
      groupsWithBlocks[1],
    ])
    repository.findManyByPeriodId.mockResolvedValue([application, otherApplication])

    repository.findManyInterviewsByPeriodId.mockResolvedValue([
      {
        ...interview,
        groupSelectionId: "other-selection",
        interviewBlockId: otherBlock.id,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
      },
    ])

    const scheduling = service.scheduleInterview(handle, "selection-0", placement)

    if (isAccepted) {
      await expect(scheduling).resolves.toEqual(interview)
    } else {
      await expect(scheduling).rejects.toThrow(InvalidArgumentError)

      expect(repository.createInterview).not.toHaveBeenCalled()
    }
  })

  it.each([
    ["2026-10-12T07:00:00Z", "2026-10-12T07:30:00Z", true],
    ["2026-10-12T14:30:00Z", "2026-10-12T15:00:00Z", true],
    ["2026-10-12T06:59:59.999Z", "2026-10-12T07:29:59.999Z", false],
    ["2026-10-12T14:30:00.001Z", "2026-10-12T15:00:00.001Z", false],
  ])("honors the exact interview window boundaries: %s", async (startsAt, endsAt, isAccepted) => {
    const { service, repository } = setup()
    const scheduling = service.scheduleInterview(handle, "selection-0", {
      ...placement,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
    })

    if (isAccepted) {
      await expect(scheduling).resolves.toEqual(interview)
    } else {
      await expect(scheduling).rejects.toThrow(InvalidArgumentError)

      expect(repository.createInterview).not.toHaveBeenCalled()
    }
  })

  it("does not use another applicant's availability", async () => {
    const { service, repository } = setup()

    repository.findManyByPeriodId.mockResolvedValue([
      { ...application, availabilityBlocks: [] },
      {
        ...otherApplication,
        availabilityBlocks: application.availabilityBlocks,
      },
    ])

    await expect(service.scheduleInterview(handle, "selection-0", placement)).rejects.toThrow(InvalidArgumentError)

    expect(repository.createInterview).not.toHaveBeenCalled()
  })

  it("rejects corrections when the selection or interview no longer exists", async () => {
    const { service, repository } = setup()

    repository.findByGroupSelectionId.mockResolvedValue(null)

    await expect(service.scheduleInterview(handle, "missing-selection", placement)).rejects.toThrow(NotFoundError)
    await expect(
      service.rescheduleInterview(
        handle,
        interview.id,
        { startsAt: interview.startsAt, locationName: "Room" },
        ORGANIZER
      )
    ).rejects.toThrow(NotFoundError)
    repository.findInterviewById.mockResolvedValue(null)

    await expect(service.cancelInterview(handle, interview.id)).rejects.toThrow(NotFoundError)

    expect(repository.createInterview).not.toHaveBeenCalled()
    expect(repository.updateInterview).not.toHaveBeenCalled()
    expect(repository.deleteInterview).not.toHaveBeenCalled()
  })

  it("reschedules one published interview without changing publication or other interviews", async () => {
    const { service, repository } = setup()

    repository.findPeriodById.mockResolvedValue({
      ...period,
      interviewsPublishedAt: closedTime,
    })

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])

    repository.findManyInterviewBlocksByGroupId.mockResolvedValue(groupsWithBlocks[0].interviewBlocks)

    await service.rescheduleInterview(
      handle,
      interview.id,
      {
        locationName: "Room",
        startsAt: new Date("2026-10-12T11:00:00Z"),
      },
      ORGANIZER
    )

    expect(repository.updateInterview).toHaveBeenCalledWith(
      handle,
      interview.id,
      expect.objectContaining({
        startsAt: new Date("2026-10-12T11:00:00Z"),
      })
    )

    expect(repository.deleteInterviewsByPeriodId).not.toHaveBeenCalled()

    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("cancels one published interview without unpublishing", async () => {
    const { service, repository } = setup()

    repository.findPeriodById.mockResolvedValue({
      ...period,
      interviewsPublishedAt: closedTime,
    })

    await service.cancelInterview(handle, interview.id)

    expect(repository.deleteInterview).toHaveBeenCalledWith(handle, interview.id)

    expect(repository.setInterviewsPublishedAt).not.toHaveBeenCalled()
  })

  it("rejects an interview block owned by another committee", async () => {
    const { service, repository } = setup()

    await expect(
      service.scheduleInterview(handle, "selection-0", {
        ...placement,
        interviewBlockId: "block-additive",
      })
    ).rejects.toThrow(InvalidArgumentError)

    expect(repository.createInterview).not.toHaveBeenCalled()
  })

  it("rejects an incorrect duration", async () => {
    const { service } = setup()

    await expect(
      service.scheduleInterview(handle, "selection-0", {
        ...placement,
        endsAt: new Date("2026-10-12T10:20:00Z"),
      })
    ).rejects.toThrow(InvalidArgumentError)
  })

  it("rejects a second interview for the same selection", async () => {
    const { service, repository } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([interview])

    await expect(service.scheduleInterview(handle, "selection-0", placement)).rejects.toThrow(InvalidArgumentError)
  })

  it("rejects insufficient travel time between an applicant's interviews", async () => {
    const { service, repository } = setup()

    repository.findManyInterviewsByPeriodId.mockResolvedValue([
      {
        ...interview,
        groupSelectionId: "selection-1",
        applicationGroupId: "additive",
        interviewBlockId: "block-additive",
        startsAt: new Date("2026-10-12T09:30:00Z"),
        endsAt: new Date("2026-10-12T10:00:00Z"),
      },
    ])

    await expect(service.scheduleInterview(handle, "selection-0", placement)).rejects.toThrow(InvalidArgumentError)
  })

  it("merges touching availability before validating a correction", async () => {
    const { service, repository } = setup()

    repository.findManyByPeriodId.mockResolvedValue([
      {
        ...application,
        availabilityBlocks: [
          {
            ...application.availabilityBlocks[0],
            startsAt: new Date("2026-10-12T10:00:00Z"),
            endsAt: new Date("2026-10-12T10:15:00Z"),
          },
          {
            ...application.availabilityBlocks[0],
            startsAt: new Date("2026-10-12T10:15:00Z"),
            endsAt: new Date("2026-10-12T10:30:00Z"),
          },
        ],
      },
    ])

    await expect(service.scheduleInterview(handle, "selection-0", placement)).resolves.toEqual(interview)
  })

  it("rejects room double booking by different applicants", async () => {
    const { service, repository } = setup()

    repository.findManyByPeriodId.mockResolvedValue([application, otherApplication])

    repository.findManyInterviewsByPeriodId.mockResolvedValue([
      {
        ...interview,
        groupSelectionId: "other-selection",
      },
    ])

    await expect(service.scheduleInterview(handle, "selection-0", placement)).rejects.toThrow(InvalidArgumentError)
  })

  it("rejects availability with a gap", async () => {
    const { service, repository } = setup()

    repository.findManyByPeriodId.mockResolvedValue([
      {
        ...application,
        availabilityBlocks: [
          {
            ...application.availabilityBlocks[0],
            startsAt: new Date("2026-10-12T10:00:00Z"),
            endsAt: new Date("2026-10-12T10:10:00Z"),
          },
          {
            ...application.availabilityBlocks[0],
            startsAt: new Date("2026-10-12T10:20:00Z"),
            endsAt: new Date("2026-10-12T10:30:00Z"),
          },
        ],
      },
    ])

    await expect(service.scheduleInterview(handle, "selection-0", placement)).rejects.toThrow(InvalidArgumentError)
  })
})
