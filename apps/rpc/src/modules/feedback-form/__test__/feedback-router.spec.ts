import type { DBHandle } from "@dotkomonline/db"
import { NotFoundError } from "../../../error"
import type { TRPCContext } from "../../../trpc"
import { feedbackRouter } from "../feedback-router"

describe("feedback public attendee grade counts", () => {
  it("validates the public results token and returns attendee grade counts", async () => {
    const txHandle = {} as DBHandle
    const feedbackFormService = {
      getPublicForm: vi.fn().mockResolvedValue({ eventId: "event-1" }),
    }
    const eventService = {
      getEventById: vi.fn().mockResolvedValue({ id: "event-1", attendanceId: "attendance-1" }),
    }
    const attendanceService = {
      getAttendanceById: vi.fn().mockResolvedValue({
        attendees: [{ userGrade: 2 }, { userGrade: 2 }, { userGrade: 4 }, { userGrade: null }],
      }),
    }

    const ctx = {
      principal: null,
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      feedbackFormService,
      eventService,
      attendanceService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = feedbackRouter.createCaller(ctx)

    await expect(caller.getPublicAttendeeGradeCounts("public-token")).resolves.toEqual([
      { grade: 2, count: 2 },
      { grade: 4, count: 1 },
    ])
    expect(feedbackFormService.getPublicForm).toHaveBeenCalledWith(ctx.prisma, "public-token")
    expect(eventService.getEventById).toHaveBeenCalledWith(ctx.prisma, "event-1")
    expect(attendanceService.getAttendanceById).toHaveBeenCalledWith(ctx.prisma, "attendance-1")
  })

  it("rejects an invalid public results token", async () => {
    const txHandle = {} as DBHandle
    const feedbackFormService = {
      getPublicForm: vi.fn().mockRejectedValue(new NotFoundError("FeedbackForm not found")),
    }
    const eventService = {
      getEventById: vi.fn(),
    }
    const attendanceService = {
      getAttendanceById: vi.fn(),
    }

    const ctx = {
      principal: null,
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      feedbackFormService,
      eventService,
      attendanceService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = feedbackRouter.createCaller(ctx)

    await expect(caller.getPublicAttendeeGradeCounts("bad-token")).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    expect(eventService.getEventById).not.toHaveBeenCalled()
    expect(attendanceService.getAttendanceById).not.toHaveBeenCalled()
  })
})
