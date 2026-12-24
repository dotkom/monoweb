import { describe, expect, it } from "vitest"
import { core, dbClient } from "../../../vitest-integration.setup"

describe("claiming due tasks", () => {
  it("prioritizes due reservations and deadlines over earlier feedback work in schedule order", async () => {
    await dbClient.task.createMany({
      data: [
        {
          id: "feedback",
          type: "SEND_FEEDBACK_FORM_EMAILS",
          scheduledAt: new Date(0),
        },
        {
          id: "reservation",
          type: "RESERVE_ATTENDEE",
          scheduledAt: new Date(1),
        },
        {
          id: "deadline",
          type: "VERIFY_ATTENDANCE_COMPLETION",
          scheduledAt: new Date(),
        },
      ],
    })

    const reservation = await core.taskService.claimNextTask(dbClient)
    const deadline = await core.taskService.claimNextTask(dbClient)
    const feedback = await core.taskService.claimNextTask(dbClient)

    expect(reservation?.id).toBe("reservation")
    expect(deadline?.id).toBe("deadline")
    expect(feedback?.id).toBe("feedback")
    expect(await core.taskService.claimNextTask(dbClient)).toBeNull()
  })

  it("reclaims a timed-out feedback task only once", async () => {
    const startedAt = new Date(Date.now() - 6 * 60_000)
    await dbClient.task.create({
      data: {
        id: "feedback",
        type: "SEND_FEEDBACK_FORM_EMAILS",
        status: "RUNNING",
        scheduledAt: startedAt,
        processedAt: startedAt,
      },
    })

    const task = await core.taskService.claimNextTask(dbClient)
    expect(task?.id).toBe("feedback")
    expect(task?.processedAt.getTime()).toBeGreaterThan(startedAt.getTime())
    expect(await core.taskService.claimNextTask(dbClient)).toBeNull()
  })

  it("skips a task locked by another worker and claims only eligible rows", async () => {
    const overdue = new Date(Date.now() - 60 * 60_000)
    const future = new Date(Date.now() + 60 * 60_000)

    await dbClient.task.createMany({
      data: [
        {
          id: "unsupported",
          type: "NOTIFICATION_SEND_EVENT_REMINDER",
          scheduledAt: overdue,
        },
        {
          id: "first",
          type: "MERGE_ATTENDANCE_POOLS",
          scheduledAt: overdue,
        },
        {
          id: "second",
          type: "VERIFY_ATTENDANCE_COMPLETION",
          scheduledAt: new Date(),
        },
        {
          id: "future",
          type: "MERGE_ATTENDANCE_POOLS",
          scheduledAt: future,
        },
        {
          id: "running",
          type: "MERGE_ATTENDANCE_POOLS",
          status: "RUNNING",
          scheduledAt: overdue,
          processedAt: new Date(Date.now() - 4 * 60_000),
        },
        {
          id: "completed",
          type: "SEND_FEEDBACK_FORM_EMAILS",
          status: "COMPLETED",
          scheduledAt: overdue,
          processedAt: overdue,
        },
      ],
    })

    await dbClient.$transaction(async (handle) => {
      const first = await core.taskService.claimNextTask(handle)
      expect(first).toMatchObject({ id: "first", status: "RUNNING", processedAt: expect.any(Date) })

      // The first connection still holds the row lock while the second worker polls.
      const second = await core.taskService.claimNextTask(dbClient)
      expect(second).toMatchObject({ id: "second", status: "RUNNING", processedAt: expect.any(Date) })
    })

    expect(await core.taskService.claimNextTask(dbClient)).toBeNull()
  })
})
