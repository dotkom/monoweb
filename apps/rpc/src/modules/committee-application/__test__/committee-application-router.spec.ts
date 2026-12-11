import type { DBClient, DBHandle } from "@dotkomonline/db"
import { describe, expect, it } from "vitest"
import { mock, mockDeep } from "vitest-mock-extended"
import { FailedPreconditionError } from "../../../error"
import { createTrpcContext, type Principal } from "../../../trpc"
import type { ServiceLayer } from "../../core"
import type {
  CommitteeApplication,
  CommitteeApplicationApplicantDetails,
  CommitteeApplicationGroup,
  CommitteeApplicationInterview,
  CommitteeApplicationInterviewSchedule,
  CommitteeApplicationPeriod,
} from "../committee-application"
import { committeeApplicationRouter } from "../committee-application-router"
import type {
  CommitteeApplicationInterviewProposal,
  CommitteeApplicationInterviewPublication,
  CommitteeApplicationService,
} from "../committee-application-service"

const timestamp = new Date("2026-10-12T12:00:00Z")
const period: CommitteeApplicationPeriod = {
  id: "period",
  organizerIds: ["current-user", "second-user"],
  name: "Committee applications",
  createdAt: timestamp,
  updatedAt: timestamp,
  isDraft: false,
  isAcceptingApplications: true,
  applicationsOpenAt: timestamp,
  applicationsCloseAt: timestamp,
  interviewsStartDate: timestamp,
  interviewsEndDate: timestamp,
  interviewsStartTime: "09:00",
  interviewsEndTime: "17:00",
  interviewsPublishedAt: null,
}
const schedule: CommitteeApplicationInterviewSchedule = {
  applicationPeriodId: period.id,
  interviewsPublishedAt: null,
  totalWantedInterviews: 0,
  matchedInterviews: 0,
  groups: [],
}

const applicationGroup: CommitteeApplicationGroup = {
  id: "application-group",
  applicationPeriodId: period.id,
  groupId: "appkom",
  type: "EXCLUSIVE",
  interviewDuration: "MINUTES_30",
  createdAt: timestamp,
  updatedAt: timestamp,
}
const application: CommitteeApplication = {
  id: "application",
  applicationPeriodId: period.id,
  userId: "current-user",
  aboutMe: "My application",
  studyYear: 2,
  groupSelections: [],
  availabilityBlocks: [],
  createdAt: timestamp,
  updatedAt: timestamp,
}
const applicantDetails: CommitteeApplicationApplicantDetails = {
  applicationId: application.id,
  name: "Applicant",
  email: "applicant@example.com",
  phone: null,
  studyYear: 2,
  aboutMe: application.aboutMe,
  createdAt: timestamp,
  availability: [],
  groupSelections: [
    { applicationGroupId: applicationGroup.id, groupId: "appkom", rank: 1, interview: null },
    { applicationGroupId: "other-application-group", groupId: "bedkom", rank: 2, interview: null },
  ],
}
const periodInput = { applicationPeriodId: period.id }
const applicationGroupInput = { applicationGroupId: applicationGroup.id }
const applicationInput = { applicationId: application.id }
const interviewInput = { interviewId: "interview" }
const interviewPlacement = {
  interviewBlockId: "block",
  startsAt: timestamp,
  endsAt: new Date(timestamp.getTime() + 30 * 60_000),
}
const interview: CommitteeApplicationInterview = {
  ...interviewPlacement,
  id: interviewInput.interviewId,
  groupSelectionId: "selection",
  applicationGroupId: applicationGroup.id,
  createdAt: timestamp,
  updatedAt: timestamp,
}
const applicationSubmission = {
  aboutMe: application.aboutMe,
  studyYear: 2,
  groupSelections: [{ applicationGroupId: applicationGroup.id, rank: 1 }],
  interviewAvailability: [{ startsAt: interviewPlacement.startsAt, endsAt: interviewPlacement.endsAt }],
}

type CommitteeApplicationCaller = ReturnType<typeof committeeApplicationRouter.createCaller>

const administratorRequests: {
  name: string
  perform: (caller: CommitteeApplicationCaller) => Promise<unknown>
  serviceMethod: keyof CommitteeApplicationService
}[] = [
  {
    name: "createPeriod",
    perform: (caller) => {
      return caller.createPeriod({
        applicationPeriod: period,
        groups: [{ groupId: applicationGroup.groupId, type: applicationGroup.type }],
      })
    },
    serviceMethod: "createPeriod",
  },
  {
    name: "deletePeriod",
    perform: (caller) => {
      return caller.deletePeriod(periodInput)
    },
    serviceMethod: "deletePeriod",
  },
  {
    name: "getPeriodById",
    perform: (caller) => {
      return caller.getPeriodById(periodInput)
    },
    serviceMethod: "getPeriodById",
  },
  {
    name: "findManyPeriods",
    perform: (caller) => {
      return caller.findManyPeriods()
    },
    serviceMethod: "findManyPeriods",
  },
  {
    name: "updatePeriod",
    perform: (caller) => {
      return caller.updatePeriod({ ...periodInput, applicationPeriod: { name: "Updated period" } })
    },
    serviceMethod: "updatePeriod",
  },
  {
    name: "findManyGroups",
    perform: (caller) => {
      return caller.findManyGroups(periodInput)
    },
    serviceMethod: "findManyGroupsByPeriodId",
  },
  {
    name: "getApplicationGroupById",
    perform: (caller) => {
      return caller.getApplicationGroupById(applicationGroupInput)
    },
    serviceMethod: "getApplicationGroupById",
  },
  {
    name: "getApplicationById",
    perform: (caller) => {
      return caller.getApplicationById(applicationInput)
    },
    serviceMethod: "getApplicationById",
  },
  {
    name: "findManyApplicationsByPeriodId",
    perform: (caller) => {
      return caller.findManyApplicationsByPeriodId(periodInput)
    },
    serviceMethod: "findManyApplicationsByPeriodId",
  },
  {
    name: "findManyInterviewBlocks",
    perform: (caller) => {
      return caller.findManyInterviewBlocks(applicationGroupInput)
    },
    serviceMethod: "findManyInterviewBlocksByGroupId",
  },
  {
    name: "setInterviewBlocks",
    perform: (caller) => {
      return caller.setInterviewBlocks({
        ...applicationGroupInput,
        interviewDuration: "MINUTES_30",
        interviewBlocks: [],
      })
    },
    serviceMethod: "setInterviewBlocks",
  },
  {
    name: "scheduleInterview",
    perform: (caller) => {
      return caller.scheduleInterview({ groupSelectionId: "selection", interview: interviewPlacement })
    },
    serviceMethod: "scheduleInterview",
  },
  {
    name: "cancelInterview",
    perform: (caller) => {
      return caller.cancelInterview(interviewInput)
    },
    serviceMethod: "cancelInterview",
  },
  {
    name: "getInterviewById",
    perform: (caller) => {
      return caller.getInterviewById(interviewInput)
    },
    serviceMethod: "getInterviewById",
  },
  {
    name: "rescheduleInterview",
    perform: (caller) => {
      return caller.rescheduleInterview({ ...interviewInput, interview: interviewPlacement })
    },
    serviceMethod: "rescheduleInterview",
  },
  {
    name: "generateInterviews",
    perform: (caller) => {
      return caller.generateInterviews(periodInput)
    },
    serviceMethod: "generateInterviews",
  },
  {
    name: "clearInterviews",
    perform: (caller) => {
      return caller.clearInterviews(periodInput)
    },
    serviceMethod: "clearInterviews",
  },
  {
    name: "getInterviewSchedule",
    perform: (caller) => {
      return caller.getInterviewSchedule(periodInput)
    },
    serviceMethod: "getInterviewSchedule",
  },
  {
    name: "findManyGroupMatchings",
    perform: (caller) => {
      return caller.findManyGroupMatchings(periodInput)
    },
    serviceMethod: "getInterviewSchedule",
  },
  {
    name: "confirmInterviews",
    perform: (caller) => {
      return caller.confirmInterviews(periodInput)
    },
    serviceMethod: "prepareInterviewPublication",
  },
  {
    name: "revertInterviewPublicationAndMatching",
    perform: (caller) => {
      return caller.revertInterviewPublicationAndMatching(periodInput)
    },
    serviceMethod: "revertInterviewPublicationAndMatching",
  },
]

function principalWithGroups(groupIds: string[], subject = "current-user"): Principal {
  return {
    subject,
    affiliations: new Map(groupIds.map((groupId) => [groupId, new Set()])),
    scopes: new Set(),
  }
}

async function setup(principal: Principal | null = principalWithGroups(["hs"])) {
  const prisma = mockDeep<DBClient>()
  const transactionHandle = mockDeep<DBHandle>()
  const service = mockDeep<CommitteeApplicationService>()
  const groupService = mockDeep<ServiceLayer["groupService"]>()
  let isInTransaction = false
  service.findPeriodOrganizerIds.mockResolvedValue(period.organizerIds)
  service.isApplicationPublishedToGroup.mockResolvedValue(true)

  groupService.findActiveGroupIdsByUserId.mockResolvedValue(Array.from(principal?.affiliations.keys() ?? []))
  service.findPublishedGroupMatchings.mockResolvedValue([])
  service.getApplicantDetailsById.mockResolvedValue(applicantDetails)

  service.createPeriod.mockResolvedValue(period)
  service.getPeriodById.mockResolvedValue(period)
  service.findManyPeriods.mockResolvedValue([period])
  service.updatePeriod.mockResolvedValue(period)
  service.findManyGroupsByPeriodId.mockResolvedValue([])
  service.getApplicationGroupById.mockResolvedValue(applicationGroup)
  service.getApplicationById.mockResolvedValue(application)
  service.findManyApplicationsByPeriodId.mockResolvedValue([application])
  service.findManyInterviewBlocksByGroupId.mockResolvedValue([])
  service.setInterviewBlocks.mockResolvedValue([])
  service.scheduleInterview.mockResolvedValue(interview)
  service.getInterviewById.mockResolvedValue(interview)
  service.rescheduleInterview.mockResolvedValue(interview)
  service.generateInterviews.mockResolvedValue(mock())
  service.saveGeneratedInterviews.mockResolvedValue(schedule)
  service.getInterviewSchedule.mockResolvedValue(schedule)
  service.prepareInterviewPublication.mockResolvedValue(mock())
  service.confirmInterviews.mockResolvedValue({ ...period, interviewsPublishedAt: timestamp })
  service.revertInterviewPublicationAndMatching.mockResolvedValue(period)

  transactionHandle.auditTransaction.create.mockResolvedValue(mock({ id: "audit" }))
  prisma.$transaction.mockImplementation(async (callback) => {
    isInTransaction = true

    try {
      return await callback(transactionHandle)
    } finally {
      isInTransaction = false
    }
  })

  const context = await createTrpcContext(
    principal,
    { ...mock<ServiceLayer>(), prisma, groupService, committeeApplicationService: service },
    "test"
  )

  return {
    caller: committeeApplicationRouter.createCaller(context),
    prisma,
    transactionHandle,
    service,
    isInTransaction: () => isInTransaction,
  }
}

describe("interview matching transaction boundaries", () => {
  it("finishes read-only generation before opening the audited save transaction", async () => {
    const { caller, prisma, transactionHandle, service, isInTransaction } = await setup()
    const started = Promise.withResolvers<void>()
    const computation = Promise.withResolvers<CommitteeApplicationInterviewProposal>()
    const proposal = mock<CommitteeApplicationInterviewProposal>()

    service.generateInterviews.mockImplementation(async (handle) => {
      started.resolve()
      expect(handle).toBe(prisma)
      expect(isInTransaction()).toBe(false)

      return computation.promise
    })
    service.saveGeneratedInterviews.mockImplementation(async (handle, applicationPeriodId, receivedProposal) => {
      expect(handle).toBe(transactionHandle)
      expect(applicationPeriodId).toBe(period.id)
      expect(receivedProposal).toBe(proposal)
      expect(isInTransaction()).toBe(true)

      return schedule
    })

    const pendingSchedule = caller.generateInterviews({ applicationPeriodId: period.id })

    await started.promise

    expect(prisma.$transaction).not.toHaveBeenCalled()
    expect(transactionHandle.auditTransaction.create).not.toHaveBeenCalled()

    computation.resolve(proposal)

    await expect(pendingSchedule).resolves.toEqual(schedule)

    expect(prisma.$transaction).toHaveBeenCalledExactlyOnceWith(expect.any(Function), {
      isolationLevel: "Serializable",
    })
    expect(transactionHandle.auditTransaction.update).toHaveBeenCalledWith({
      where: {
        id: "audit",
      },
      data: {
        name: `Generate draft interview schedule for committee application period(ID=${period.id}) (0 of 0 interviews matched)`,
      },
    })
  })

  it("finishes the fresh publication check before opening the audited publication transaction", async () => {
    const { caller, prisma, transactionHandle, service, isInTransaction } = await setup()
    const started = Promise.withResolvers<void>()
    const computation = Promise.withResolvers<CommitteeApplicationInterviewPublication | null>()
    const proposal = mock<CommitteeApplicationInterviewPublication>()
    const publishedPeriod = { ...period, interviewsPublishedAt: timestamp }

    service.prepareInterviewPublication.mockImplementation(async (handle) => {
      started.resolve()
      expect(handle).toBe(prisma)
      expect(isInTransaction()).toBe(false)

      return computation.promise
    })
    service.confirmInterviews.mockImplementation(async (handle, applicationPeriodId, receivedProposal) => {
      expect(handle).toBe(transactionHandle)
      expect(applicationPeriodId).toBe(period.id)
      expect(receivedProposal).toBe(proposal)
      expect(isInTransaction()).toBe(true)

      return publishedPeriod
    })

    const pendingPeriod = caller.confirmInterviews({ applicationPeriodId: period.id })

    await started.promise

    expect(prisma.$transaction).not.toHaveBeenCalled()
    expect(transactionHandle.auditTransaction.create).not.toHaveBeenCalled()

    computation.resolve(proposal)

    await expect(pendingPeriod).resolves.toEqual(publishedPeriod)

    expect(prisma.$transaction).toHaveBeenCalledTimes(1)
    expect(transactionHandle.auditTransaction.update).toHaveBeenCalledWith({
      where: {
        id: "audit",
      },
      data: {
        name: `Publish interview schedule for committee application period "${period.name}" (ID=${period.id})`,
      },
    })
  })

  it.each(["generate", "publish"])("does not open a transaction when %s preparation fails", async (operation) => {
    const { caller, prisma, service } = await setup()
    const error = new FailedPreconditionError("The draft needs review")

    service.generateInterviews.mockRejectedValue(error)
    service.prepareInterviewPublication.mockRejectedValue(error)

    const result =
      operation === "generate"
        ? caller.generateInterviews({ applicationPeriodId: period.id })
        : caller.confirmInterviews({ applicationPeriodId: period.id })

    await expect(result).rejects.toMatchObject({ code: "PRECONDITION_FAILED" })

    expect(prisma.$transaction).not.toHaveBeenCalled()
    expect(service.saveGeneratedInterviews).not.toHaveBeenCalled()
    expect(service.confirmInterviews).not.toHaveBeenCalled()
  })

  it("propagates stale-proposal rejection without recording a successful save", async () => {
    const { caller, transactionHandle, service } = await setup()

    service.generateInterviews.mockResolvedValue(mock())
    service.saveGeneratedInterviews.mockRejectedValue(new FailedPreconditionError("The inputs changed"))

    await expect(caller.generateInterviews({ applicationPeriodId: period.id })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    })

    expect(transactionHandle.auditTransaction.update).not.toHaveBeenCalled()
  })

  it("checks the appointment and reads the private schedule in the same snapshot", async () => {
    const { caller, prisma, service, transactionHandle } = await setup()

    service.findOpenPeriod.mockResolvedValue(null)
    service.getPeriodById.mockResolvedValue(period)
    service.getInterviewSchedule.mockResolvedValue(schedule)

    await expect(caller.findOpenPeriod()).resolves.toBeNull()
    await expect(caller.getPeriodById({ applicationPeriodId: period.id })).resolves.toEqual(period)
    await expect(caller.getInterviewSchedule({ applicationPeriodId: period.id })).resolves.toEqual(schedule)

    expect(service.findOpenPeriod).toHaveBeenCalledWith(prisma)
    expect(service.getPeriodById).toHaveBeenCalledWith(prisma, period.id)
    expect(service.getInterviewSchedule).toHaveBeenCalledWith(transactionHandle, period.id)
    expect(prisma.$transaction).toHaveBeenCalledTimes(1)
  })
})

describe.each(administratorRequests)("authorization for $name", ({ name, perform, serviceMethod }) => {
  it.each(period.organizerIds)("allows appointed organizer %s", async (subject) => {
    const { caller, service } = await setup(principalWithGroups(["hs"], subject))

    await perform(caller)

    expect(service[serviceMethod]).toHaveBeenCalledOnce()
  })

  it("rejects anonymous callers", async () => {
    const { caller, service } = await setup(null)

    await expect(perform(caller)).rejects.toMatchObject({ code: "UNAUTHORIZED" })
    expect(service[serviceMethod]).not.toHaveBeenCalled()
  })

  const configurationReads = [
    "getPeriodById",
    "findManyPeriods",
    "findManyGroups",
    "getApplicationGroupById",
    "findManyInterviewBlocks",
    "setInterviewBlocks",
  ]
  const isOrganizerOnly =
    !configurationReads.includes(name) && name !== "createPeriod" && name !== "findManyGroupMatchings"

  if (isOrganizerOnly) {
    it.each(["dotkom", "hs", "appkom"])("denies an unappointed %s member", async (group) => {
      const { caller, service } = await setup(principalWithGroups([group], "unappointed"))

      await expect(perform(caller)).rejects.toMatchObject({ code: "FORBIDDEN" })
      expect(service[serviceMethod]).not.toHaveBeenCalled()
    })
  }
})

describe("published committee views", () => {
  const input = { ...applicationInput, ...applicationGroupInput }

  it.each(["dotkom", "hs", "bedkom"])("denies an unrelated %s member before opening the submission", async (group) => {
    const { caller, service } = await setup(principalWithGroups([group], "unappointed"))

    await expect(caller.getApplicantDetails(input)).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect(service.findPeriodOrganizerIds).toHaveBeenCalledWith(expect.anything(), {
      applicationId: input.applicationId,
    })
    expect(service.getApplicantDetailsById).not.toHaveBeenCalled()
  })

  it("requires publication for detail and signup, including for a member of the right committee", async () => {
    const { caller, service } = await setup(principalWithGroups(["appkom"], "committee-member"))
    service.isApplicationPublishedToGroup.mockResolvedValue(false)

    await expect(caller.getApplicantDetails(input)).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(caller.setInterviewAttendance({ ...input, isAttending: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    expect(service.isApplicationPublishedToGroup).toHaveBeenCalledWith(
      expect.anything(),
      application.id,
      applicationGroup.id
    )
    expect(service.getApplicantDetailsById).not.toHaveBeenCalled()
    expect(service.setInterviewAttendance).not.toHaveBeenCalled()
  })

  it.each([
    "dotkom",
    "bedkom",
    "fagkom",
  ])("returns only the allowed fields to %s, including for an unmatched applicant", async (groupId) => {
    const { caller, service } = await setup(principalWithGroups([groupId], "committee-member"))
    const selection = { ...applicantDetails.groupSelections[0], groupId }
    const dotdagene = { ...selection, groupId: "dotdagene", applicationGroupId: "dotdagene-participation", rank: null }
    service.getApplicationGroupById.mockResolvedValue({ ...applicationGroup, groupId })

    for (const alsoApplied of [true, false]) {
      service.getApplicantDetailsById.mockResolvedValue({
        ...applicantDetails,
        groupSelections: alsoApplied ? [selection, dotdagene] : [selection],
      })
      const result = await caller.getApplicantDetails(input)

      expect(result.groupSelections).toEqual([{ applicationGroupId: applicationGroup.id, groupId, interview: null }])
      expect(result).not.toHaveProperty("availability")
      expect(result.aboutMe).toBe(applicantDetails.aboutMe)

      if (groupId === "dotkom") {
        expect(result).not.toHaveProperty("alsoAppliedToDotdagene")
      } else {
        expect(result).toHaveProperty("alsoAppliedToDotdagene", alsoApplied)
      }
    }
  })

  it("requests published matches for the caller's active groups", async () => {
    const { caller, transactionHandle, service } = await setup(principalWithGroups(["appkom"], "committee-member"))

    await expect(caller.findManyGroupMatchings(periodInput)).resolves.toEqual([])

    expect(service.findPublishedGroupMatchings).toHaveBeenCalledWith(transactionHandle, period.id, ["appkom"])
    expect(service.getInterviewSchedule).not.toHaveBeenCalled()
  })

  it("uses the caller's identity for signup and leaves the applicant link out of the audit log", async () => {
    const { caller, transactionHandle, service } = await setup(principalWithGroups(["appkom"], "committee-member"))

    for (const isAttending of [true, false]) {
      await caller.setInterviewAttendance({ ...input, isAttending })
      expect(service.setInterviewAttendance).toHaveBeenLastCalledWith(
        transactionHandle,
        application.id,
        applicationGroup.id,
        "committee-member",
        isAttending
      )
    }

    expect(transactionHandle.auditTransaction.create).not.toHaveBeenCalled()
  })
})

describe("applicant self-service authorization", () => {
  it("allows anonymous callers to find the open period", async () => {
    const { caller, service, prisma } = await setup(null)

    service.findOpenPeriod.mockResolvedValue(null)

    await expect(caller.findOpenPeriod()).resolves.toBeNull()

    expect(service.findOpenPeriod).toHaveBeenCalledWith(prisma)
  })

  it("uses the signed-in applicant for submission, updates, and their application view", async () => {
    const { caller, prisma, transactionHandle, service } = await setup(principalWithGroups([]))
    const submission = { ...applicationSubmission, ...periodInput, userId: "another-user" }
    const viewInput = { ...periodInput, userId: "another-user" }

    service.submitApplication.mockResolvedValue(application)
    service.updateApplication.mockResolvedValue(application)
    service.findApplicantView.mockResolvedValue(null)

    await expect(caller.submitApplication(submission)).resolves.toEqual(application)
    await expect(
      caller.updateApplication({ ...applicationInput, application: applicationSubmission })
    ).resolves.toEqual(application)
    await expect(caller.findMyApplication(viewInput)).resolves.toBeNull()

    expect(service.submitApplication).toHaveBeenCalledWith(transactionHandle, "current-user", {
      ...applicationSubmission,
      ...periodInput,
    })
    expect(service.updateApplication).toHaveBeenCalledWith(
      transactionHandle,
      "current-user",
      application.id,
      applicationSubmission
    )
    expect(service.findApplicantView).toHaveBeenCalledWith(transactionHandle, "current-user", period.id)
    expect(prisma.$transaction).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "RepeatableRead" })
  })

  it("rejects anonymous self-service requests before calling the service", async () => {
    const { caller, prisma, service } = await setup(null)

    await expect(caller.submitApplication({ ...applicationSubmission, ...periodInput })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    })
    await expect(
      caller.updateApplication({ ...applicationInput, application: applicationSubmission })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" })
    await expect(caller.findMyApplication(periodInput)).rejects.toMatchObject({ code: "UNAUTHORIZED" })

    expect(service.submitApplication).not.toHaveBeenCalled()
    expect(service.updateApplication).not.toHaveBeenCalled()
    expect(service.findApplicantView).not.toHaveBeenCalled()
    expect(prisma.$transaction).not.toHaveBeenCalled()
  })
})
