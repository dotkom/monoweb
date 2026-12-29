import type { DBHandle } from "@dotkomonline/db"
import { PaginateInputSchema } from "@dotkomonline/utils"
import { z } from "zod"
import { permitIf } from "../../authorization"
import { ForbiddenError } from "../../error"
import { parseOrReport } from "../../invariant"
import {
  createAuditedDatabaseTransaction,
  withAuditLogEntry,
  withAuthentication,
  withAuthorization,
  withDatabaseTransaction,
} from "../../middlewares"
import {
  canCreateCommitteeApplicationPeriod,
  canManageCommitteeApplicationPeriod,
  canSetCommitteeApplicationInterviewBlocks,
  canViewCommitteeApplicationPeriods,
  canViewDotdageneApplicationStatus,
} from "../../permissions/committee-application-permissions"
import { CommitteeGroupSlug } from "../../permissions/principal"
import { type Principal, procedure, t } from "../../trpc"
import {
  type CommitteeApplicationApplicantDetails,
  type CommitteeApplicationPeriodTarget,
  CommitteeApplicationApplicantDetailsSchema,
  CommitteeApplicationApplicantViewSchema,
  CommitteeApplicationGroupMatchingSchema,
  CommitteeApplicationGroupSchema,
  CommitteeApplicationGroupSelectionSchema,
  CommitteeApplicationGroupStatusSchema,
  CommitteeApplicationInterviewBlockSchema,
  CommitteeApplicationInterviewBlocksSetSchema,
  CommitteeApplicationInterviewPlacementSchema,
  CommitteeApplicationInterviewScheduleSchema,
  CommitteeApplicationInterviewSchema,
  CommitteeApplicationOpenPeriodSchema,
  CommitteeApplicationPeriodCreateSchema,
  CommitteeApplicationPeriodSchema,
  CommitteeApplicationPeriodUpdateSchema,
  CommitteeApplicationSchema,
  CommitteeApplicationSubmitSchema,
  CommitteeApplicationUpdateSchema,
  InterviewSlotInputSchema,
  PublishedApplicantSchema,
  PublishedGroupMatchingSchema,
} from "./committee-application"
import type { CommitteeApplicationService } from "./committee-application-service"

const applicationPeriodInputSchema = z.object({ applicationPeriodId: CommitteeApplicationPeriodSchema.shape.id })
const applicationGroupInputSchema = z.object({ applicationGroupId: CommitteeApplicationGroupSchema.shape.id })
const applicantInputSchema = z.object({ applicationId: CommitteeApplicationSchema.shape.id })
const organizerApplicationSchema = CommitteeApplicationSchema.omit({ availabilityBlocks: true })
const interviewInputSchema = z.object({ interviewId: CommitteeApplicationInterviewSchema.shape.id })

const createPeriodProcedure = procedure
  .input(CommitteeApplicationPeriodCreateSchema)
  .output(CommitteeApplicationPeriodSchema)
  .use(withAuthentication())
  .use(withAuthorization(permitIf((principal) => canCreateCommitteeApplicationPeriod(principal))))
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    const applicationPeriod = await context.committeeApplicationService.createPeriod(
      context.handle,
      input,
      context.principal.subject
    )

    context.setAuditTransactionName(
      `Create committee application period "${applicationPeriod.name}" (ID=${applicationPeriod.id})`
    )

    return applicationPeriod
  })

const deletePeriodProcedure = procedure
  .input(applicationPeriodInputSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    await context.committeeApplicationService.deletePeriod(context.handle, input.applicationPeriodId)

    context.setAuditTransactionName(`Delete committee application period(ID=${input.applicationPeriodId})`)
  })

const getPeriodByIdProcedure = procedure
  .input(applicationPeriodInputSchema)
  .output(CommitteeApplicationPeriodSchema)
  .use(withAuthentication())
  .query(async ({ ctx: context, input }) => {
    if (!canViewCommitteeApplicationPeriods(context.principal)) {
      await requirePeriodOrganizer(context, context.prisma, input)
    }

    return context.committeeApplicationService.getPeriodById(context.prisma, input.applicationPeriodId)
  })

const findManyPeriodsProcedure = procedure
  .input(PaginateInputSchema)
  .output(CommitteeApplicationPeriodSchema.array())
  .use(withAuthentication())
  .query(({ ctx: context, input }) => {
    const organizerId = canViewCommitteeApplicationPeriods(context.principal) ? undefined : context.principal.subject

    return context.committeeApplicationService.findManyPeriods(context.prisma, input, organizerId)
  })

const findOpenPeriodProcedure = procedure
  .output(CommitteeApplicationOpenPeriodSchema.nullable())
  .query(({ ctx: context }) => {
    return context.committeeApplicationService.findOpenPeriod(context.prisma)
  })

const updatePeriodProcedure = procedure
  .input(CommitteeApplicationPeriodUpdateSchema.extend(applicationPeriodInputSchema.shape))
  .output(CommitteeApplicationPeriodSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    const { applicationPeriodId, ...update } = input
    await requirePeriodOrganizer(context, context.handle, input)

    const applicationPeriod = await context.committeeApplicationService.updatePeriod(
      context.handle,
      applicationPeriodId,
      update
    )

    context.setAuditTransactionName(
      `Update committee application period "${applicationPeriod.name}" (ID=${applicationPeriod.id})`
    )

    return applicationPeriod
  })

const findManyGroupsProcedure = procedure
  .input(applicationPeriodInputSchema)
  .output(CommitteeApplicationGroupStatusSchema.array())
  .use(withAuthentication())
  .query(async ({ ctx: context, input }) => {
    if (!canViewCommitteeApplicationPeriods(context.principal)) {
      await requirePeriodOrganizer(context, context.prisma, input)
    }

    return context.committeeApplicationService.findManyGroupsByPeriodId(context.prisma, input.applicationPeriodId)
  })

const getApplicationGroupByIdProcedure = procedure
  .input(applicationGroupInputSchema)
  .output(CommitteeApplicationGroupSchema)
  .use(withAuthentication())
  .query(async ({ ctx: context, input }) => {
    if (!canViewCommitteeApplicationPeriods(context.principal)) {
      await requirePeriodOrganizer(context, context.prisma, input)
    }

    return context.committeeApplicationService.getApplicationGroupById(context.prisma, input.applicationGroupId)
  })

const submitApplicationProcedure = procedure
  .input(CommitteeApplicationSubmitSchema)
  .output(CommitteeApplicationSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .mutation(({ ctx: context, input }) => {
    return context.committeeApplicationService.submitApplication(context.handle, context.principal.subject, input)
  })

const getApplicationByIdProcedure = procedure
  .input(applicantInputSchema)
  .output(organizerApplicationSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("RepeatableRead"))
  .query(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    return context.committeeApplicationService.getApplicationById(context.handle, input.applicationId)
  })

const findManyApplicationsByPeriodIdProcedure = procedure
  .input(applicationPeriodInputSchema.extend({ page: PaginateInputSchema }))
  .output(organizerApplicationSchema.array())
  .use(withAuthentication())
  .use(withDatabaseTransaction("RepeatableRead"))
  .query(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    return context.committeeApplicationService.findManyApplicationsByPeriodId(
      context.handle,
      input.applicationPeriodId,
      input.page
    )
  })

const findMyApplicationProcedure = procedure
  .input(z.object({ applicationPeriodId: CommitteeApplicationPeriodSchema.shape.id.optional() }).optional())
  .output(CommitteeApplicationApplicantViewSchema.nullable())
  .use(withAuthentication())
  .use(withDatabaseTransaction("RepeatableRead"))
  .query(({ ctx: context, input }) => {
    return context.committeeApplicationService.findApplicantView(
      context.handle,
      context.principal.subject,
      input?.applicationPeriodId
    )
  })

const getApplicantDetailsProcedure = procedure
  .input(applicantInputSchema.extend({ applicationGroupId: z.string().optional() }))
  .output(z.union([CommitteeApplicationApplicantDetailsSchema, PublishedApplicantSchema]))
  .use(withAuthentication())
  .use(withDatabaseTransaction("RepeatableRead"))
  .query(async ({ ctx: context, input }) => {
    const organizerIds = await context.committeeApplicationService.findPeriodOrganizerIds(context.handle, {
      applicationId: input.applicationId,
    })
    const isOrganizer = canManageCommitteeApplicationPeriod(context.principal.subject, organizerIds)

    if (isOrganizer) {
      return context.committeeApplicationService.getApplicantDetailsById(context.handle, input.applicationId)
    }

    if (input.applicationGroupId === undefined) {
      throw new ForbiddenError("Choose a committee to view its applicant")
    }

    const group = await context.committeeApplicationService.getApplicationGroupById(
      context.handle,
      input.applicationGroupId
    )

    const groupIds = await context.groupService.findActiveGroupIdsByUserId(context.handle, context.principal.subject)
    const isMember = groupIds.includes(group.groupId)

    if (!isMember) {
      throw new ForbiddenError("You must belong to this committee to read its applications")
    }

    const isPublished = await context.committeeApplicationService.isApplicationPublishedToGroup(
      context.handle,
      input.applicationId,
      group.id
    )

    if (!isPublished) {
      throw new ForbiddenError("This application is unavailable to this committee")
    }

    const details = await context.committeeApplicationService.getApplicantDetailsById(
      context.handle,
      input.applicationId
    )

    return getPublishedApplicant(details, group.id)
  })

const updateApplicationProcedure = procedure
  .input(
    z.object({ applicationId: CommitteeApplicationSchema.shape.id, application: CommitteeApplicationUpdateSchema })
  )
  .output(CommitteeApplicationSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .mutation(({ ctx: context, input }) => {
    return context.committeeApplicationService.updateApplication(
      context.handle,
      context.principal.subject,
      input.applicationId,
      input.application
    )
  })

const findManyInterviewBlocksProcedure = procedure
  .input(applicationGroupInputSchema)
  .output(CommitteeApplicationInterviewBlockSchema.array())
  .use(withAuthentication())
  .query(async ({ ctx: context, input }) => {
    if (!canViewCommitteeApplicationPeriods(context.principal)) {
      await requirePeriodOrganizer(context, context.prisma, input)
    }

    return context.committeeApplicationService.findManyInterviewBlocksByGroupId(
      context.prisma,
      input.applicationGroupId
    )
  })

const setInterviewBlocksProcedure = procedure
  .input(applicationGroupInputSchema.extend(CommitteeApplicationInterviewBlocksSetSchema.shape))
  .output(CommitteeApplicationInterviewBlockSchema.array())
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    const applicationGroup = await context.committeeApplicationService.getApplicationGroupById(
      context.handle,
      input.applicationGroupId
    )
    const organizerIds = await context.committeeApplicationService.findPeriodOrganizerIds(context.handle, {
      applicationGroupId: input.applicationGroupId,
    })

    if (
      !canSetCommitteeApplicationInterviewBlocks(
        context.principal,
        applicationGroup.representativeIds,
        organizerIds,
        applicationGroup.groupId
      )
    ) {
      throw new ForbiddenError(
        "Only a committee leader, deputy, appointed representative, organizer, or administrator can set interview availability"
      )
    }

    const interviewBlocks = await context.committeeApplicationService.setInterviewBlocks(
      context.handle,
      input.applicationGroupId,
      input
    )

    context.setAuditTransactionName(
      `Update interview availability for application group(ID=${input.applicationGroupId}) (${interviewBlocks.length} blocks)`
    )

    return interviewBlocks
  })

const scheduleInterviewProcedure = procedure
  .input(
    z.object({
      groupSelectionId: CommitteeApplicationGroupSelectionSchema.shape.id,
      interview: CommitteeApplicationInterviewPlacementSchema,
    })
  )
  .output(CommitteeApplicationInterviewSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    const interview = await context.committeeApplicationService.scheduleInterview(
      context.handle,
      input.groupSelectionId,
      input.interview
    )

    context.setAuditTransactionName(`Schedule committee interview(ID=${interview.id})`)

    return interview
  })

const cancelInterviewProcedure = procedure
  .input(interviewInputSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    await context.committeeApplicationService.cancelInterview(context.handle, input.interviewId)

    context.setAuditTransactionName(`Cancel committee interview(ID=${input.interviewId})`)
  })

const getInterviewByIdProcedure = procedure
  .input(interviewInputSchema)
  .output(CommitteeApplicationInterviewSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("RepeatableRead"))
  .query(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    return context.committeeApplicationService.getInterviewById(context.handle, input.interviewId)
  })

const assignInterviewProcedure = procedure
  .input(
    z.object({
      groupSelectionId: CommitteeApplicationGroupSelectionSchema.shape.id,
      interview: InterviewSlotInputSchema,
    })
  )
  .output(CommitteeApplicationInterviewSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    const userId = context.principal.subject
    const groupIds = await context.groupService.findActiveGroupIdsByUserId(context.handle, userId)

    const interview = await context.committeeApplicationService.assignInterview(
      context.handle,
      input.groupSelectionId,
      input.interview,
      { userId, groupIds }
    )

    context.setAuditTransactionName(`Assign committee interview(ID=${interview.id})`)

    return interview
  })

const rescheduleInterviewProcedure = procedure
  .input(interviewInputSchema.extend({ interview: InterviewSlotInputSchema }))
  .output(CommitteeApplicationInterviewSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    const userId = context.principal.subject
    const groupIds = await context.groupService.findActiveGroupIdsByUserId(context.handle, userId)

    const interview = await context.committeeApplicationService.rescheduleInterview(
      context.handle,
      input.interviewId,
      input.interview,
      { userId, groupIds }
    )

    context.setAuditTransactionName(`Reschedule committee interview(ID=${interview.id})`)

    return interview
  })

const generateInterviewsProcedure = procedure
  .input(applicationPeriodInputSchema)
  .output(CommitteeApplicationInterviewScheduleSchema)
  .use(withAuthentication())
  .mutation(async ({ ctx: context, input, path }) => {
    await requirePeriodOrganizer(context, context.prisma, input)

    const proposal = await context.committeeApplicationService.generateInterviews(
      context.prisma,
      input.applicationPeriodId
    )
    const transaction = createAuditedDatabaseTransaction({
      prisma: context.prisma,
      principal: context.principal,
      procedure: path,
      isolationLevel: "Serializable",
    })

    return transaction(async ({ handle, setAuditTransactionName }) => {
      await requirePeriodOrganizer(context, handle, input)

      const schedule = await context.committeeApplicationService.saveGeneratedInterviews(
        handle,
        input.applicationPeriodId,
        proposal
      )

      setAuditTransactionName(
        `Generate draft interview schedule for committee application period(ID=${schedule.applicationPeriodId}) ` +
          `(${schedule.matchedInterviews} of ${schedule.totalWantedInterviews} interviews matched)`
      )

      return schedule
    })
  })

const clearInterviewsProcedure = procedure
  .input(applicationPeriodInputSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    await context.committeeApplicationService.clearInterviews(context.handle, input.applicationPeriodId)

    context.setAuditTransactionName(
      `Clear draft interview schedule for committee application period(ID=${input.applicationPeriodId})`
    )
  })

const getInterviewScheduleProcedure = procedure
  .input(applicationPeriodInputSchema)
  .output(CommitteeApplicationInterviewScheduleSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("RepeatableRead"))
  .query(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    return context.committeeApplicationService.getInterviewSchedule(context.handle, input.applicationPeriodId)
  })

const findManyGroupMatchingsProcedure = procedure
  .input(applicationPeriodInputSchema)
  .output(z.array(z.union([CommitteeApplicationGroupMatchingSchema, PublishedGroupMatchingSchema])))
  .use(withAuthentication())
  .use(withDatabaseTransaction("RepeatableRead"))
  .query(async ({ ctx: context, input }) => {
    const organizerIds = await context.committeeApplicationService.findPeriodOrganizerIds(context.handle, input)
    const isOrganizer = canManageCommitteeApplicationPeriod(context.principal.subject, organizerIds)

    if (isOrganizer) {
      const schedule = await context.committeeApplicationService.getInterviewSchedule(
        context.handle,
        input.applicationPeriodId
      )

      return schedule.groups
    }

    const groupIds = await context.groupService.findActiveGroupIdsByUserId(context.handle, context.principal.subject)

    return context.committeeApplicationService.findPublishedGroupMatchings(
      context.handle,
      input.applicationPeriodId,
      groupIds
    )
  })

const confirmInterviewsProcedure = procedure
  .input(applicationPeriodInputSchema)
  .output(CommitteeApplicationPeriodSchema)
  .use(withAuthentication())
  .mutation(async ({ ctx: context, input, path }) => {
    await requirePeriodOrganizer(context, context.prisma, input)

    const proposal = await context.committeeApplicationService.prepareInterviewPublication(
      context.prisma,
      input.applicationPeriodId
    )
    const transaction = createAuditedDatabaseTransaction({
      prisma: context.prisma,
      principal: context.principal,
      procedure: path,
      isolationLevel: "Serializable",
    })

    const { applicationPeriod, didPublishInterviews } = await transaction(
      async ({ handle, setAuditTransactionName }) => {
        await requirePeriodOrganizer(context, handle, input)

        const periodBeforePublish = await context.committeeApplicationService.getPeriodById(
          handle,
          input.applicationPeriodId
        )
        const publishedPeriod = await context.committeeApplicationService.confirmInterviews(
          handle,
          input.applicationPeriodId,
          proposal
        )

        setAuditTransactionName(
          `Publish interview schedule for committee application period "${publishedPeriod.name}" (ID=${publishedPeriod.id})`
        )

        return {
          applicationPeriod: publishedPeriod,
          didPublishInterviews:
            periodBeforePublish.interviewsPublishedAt === null && publishedPeriod.interviewsPublishedAt !== null,
        }
      }
    )

    if (didPublishInterviews) {
      await context.committeeApplicationService.notifyCommitteesOfPublishedInterviews(
        context.prisma,
        applicationPeriod.id
      )
    }

    return applicationPeriod
  })

const revertInterviewPublicationAndMatchingProcedure = procedure
  .input(applicationPeriodInputSchema)
  .output(CommitteeApplicationPeriodSchema)
  .use(withAuthentication())
  .use(withDatabaseTransaction("Serializable"))
  .use(withAuditLogEntry())
  .mutation(async ({ ctx: context, input }) => {
    await requirePeriodOrganizer(context, context.handle, input)

    const applicationPeriod = await context.committeeApplicationService.revertInterviewPublicationAndMatching(
      context.handle,
      input.applicationPeriodId
    )

    context.setAuditTransactionName(
      `Unpublish and clear interview schedule for committee application period "${applicationPeriod.name}" (ID=${applicationPeriod.id})`
    )

    return applicationPeriod
  })

export const committeeApplicationRouter = t.router({
  createPeriod: createPeriodProcedure,
  deletePeriod: deletePeriodProcedure,
  getPeriodById: getPeriodByIdProcedure,
  findManyPeriods: findManyPeriodsProcedure,
  findOpenPeriod: findOpenPeriodProcedure,
  updatePeriod: updatePeriodProcedure,

  findManyGroups: findManyGroupsProcedure,
  getApplicationGroupById: getApplicationGroupByIdProcedure,

  submitApplication: submitApplicationProcedure,
  getApplicationById: getApplicationByIdProcedure,
  findManyApplicationsByPeriodId: findManyApplicationsByPeriodIdProcedure,
  findMyApplication: findMyApplicationProcedure,
  getApplicantDetails: getApplicantDetailsProcedure,
  updateApplication: updateApplicationProcedure,

  findManyInterviewBlocks: findManyInterviewBlocksProcedure,
  setInterviewBlocks: setInterviewBlocksProcedure,

  scheduleInterview: scheduleInterviewProcedure,
  cancelInterview: cancelInterviewProcedure,
  getInterviewById: getInterviewByIdProcedure,
  assignInterview: assignInterviewProcedure,
  rescheduleInterview: rescheduleInterviewProcedure,

  generateInterviews: generateInterviewsProcedure,
  clearInterviews: clearInterviewsProcedure,
  getInterviewSchedule: getInterviewScheduleProcedure,
  findManyGroupMatchings: findManyGroupMatchingsProcedure,
  confirmInterviews: confirmInterviewsProcedure,
  revertInterviewPublicationAndMatching: revertInterviewPublicationAndMatchingProcedure,
})

async function requirePeriodOrganizer(
  context: { committeeApplicationService: CommitteeApplicationService; principal: Principal },
  handle: DBHandle,
  target: CommitteeApplicationPeriodTarget
) {
  const organizerIds = await context.committeeApplicationService.findPeriodOrganizerIds(handle, target)

  if (!canManageCommitteeApplicationPeriod(context.principal.subject, organizerIds)) {
    throw new ForbiddenError("Only an organizer appointed for this period can do that")
  }
}

function getPublishedApplicant(details: CommitteeApplicationApplicantDetails, applicationGroupId: string) {
  const selection = details.groupSelections.find((group) => group.applicationGroupId === applicationGroupId)

  if (selection === undefined) {
    throw new ForbiddenError("This applicant is unavailable to this committee")
  }

  const dotdagene = canViewDotdageneApplicationStatus(selection.groupId)
    ? {
        alsoAppliedToDotdagene: details.groupSelections.some((group) => group.groupId === CommitteeGroupSlug.DOTDAGENE),
      }
    : {}

  const applicant = {
    ...details,
    groupSelections: [selection],
    ...dotdagene,
  }

  return parseOrReport(PublishedApplicantSchema, applicant, { isSensitive: true })
}
