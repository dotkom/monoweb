import { type DBClient, type DBHandle, Prisma } from "@dotkomonline/db"
import Stripe from "stripe"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import type { Configuration } from "../../configuration"
import { TaskSkippedError } from "../../error"
import type { PaymentWorkflowService } from "../payment/payment-workflow-service"
import type { PaymentRecord } from "../payment/payment"
import type { AttendanceService } from "./attendance-service"
import type { RecurringTaskService } from "../task/recurring-task-service"
import type { ClaimedTask, Task } from "../task/task"
import { ATTENDANCE_TASKS, getAttendanceTaskHandlers } from "./attendance-tasks"
import { PAYMENT_TASKS, getPaymentTaskHandlers } from "../payment/payment-tasks"
import type { TaskDiscoveryService } from "../task/task-discovery-service"
import { getLocalTaskExecutor } from "../task/task-executor"
import type { TaskSchedulingService } from "../task/task-scheduling-service"
import { getTaskService } from "../task/task-service"

function createFixture(type: Task["type"] = PAYMENT_TASKS.CHARGE_ATTENDEE.type) {
  const client = mock<DBClient>()
  const transactionHandle = mock<DBHandle>()
  const attendanceService = mock<AttendanceService>()
  const paymentWorkflowService = mock<PaymentWorkflowService>()
  const taskService = getTaskService(mock())
  const finishTask = vi.spyOn(taskService, "finishTask").mockResolvedValue(undefined)
  const discoveryService = mock<TaskDiscoveryService>()
  const controller = new AbortController()
  const payload = {
    attendeeId: "attendee",
    paymentAttemptId: "attempt",
  }
  const claimedAt = new Date()
  const task: ClaimedTask = {
    id: "task",
    type,
    payload: { ...payload, attendanceId: "attendance" },
    status: "RUNNING",
    processedAt: claimedAt,
    createdAt: claimedAt,
    scheduledAt: claimedAt,
    recurringTaskId: null,
  }
  const configuration = mock<Configuration>({
    tasks: {
      workerInterval: 100,
    },
  })

  discoveryService.querySchedulableRecurringTasks.mockResolvedValue([])
  const pendingTasks = [task]
  discoveryService.claimNextTask.mockImplementation(async () => pendingTasks.shift() ?? null)
  client.$transaction.mockImplementation(async (operation) => {
    return await operation(transactionHandle)
  })

  const executor = getLocalTaskExecutor(
    taskService,
    mock<RecurringTaskService>(),
    discoveryService,
    mock<TaskSchedulingService>(),
    {
      ...getAttendanceTaskHandlers(attendanceService),
      ...getPaymentTaskHandlers(attendanceService, paymentWorkflowService),
    },
    configuration
  )

  async function runTask(pollCount = 1) {
    executor.startWorker(client, controller.signal)

    try {
      await vi.advanceTimersByTimeAsync(configuration.tasks.workerInterval * pollCount)
    } finally {
      controller.abort()
    }
  }

  return {
    client,
    transactionHandle,
    pendingTasks,
    task,
    discoveryService,
    attendanceService,
    paymentWorkflowService,
    finishTask,
    payload,
    runTask,
  }
}

describe("task executor transaction boundaries", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("drains due tasks in sequence without waiting for another poll", async () => {
    const { client, paymentWorkflowService, pendingTasks, task, runTask, finishTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    const completionTask: ClaimedTask = { ...task, id: "deadline", type: "VERIFY_ATTENDANCE_COMPLETION" }
    const checkout = Promise.withResolvers<PaymentRecord>()
    pendingTasks.push(completionTask)
    paymentWorkflowService.openCheckout.mockReturnValue(checkout.promise)

    setTimeout(() => checkout.resolve(mock<PaymentRecord>()), 150)

    await runTask(2)

    expect(finishTask.mock.calls).toEqual([
      [client, task, "COMPLETED"],
      [client, completionTask, "COMPLETED"],
    ])
  })

  it("captures payments without an enclosing transaction and marks the task completed", async () => {
    const { client, attendanceService, finishTask, task, payload, runTask } = createFixture()

    await runTask()

    expect(client.$transaction).not.toHaveBeenCalled()
    expect(attendanceService.executeChargeAttendeeTask).toHaveBeenCalledExactlyOnceWith(client, payload)
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "COMPLETED")
  })

  it.each([
    { error: new Error("Stripe unavailable"), expectedStatus: "FAILED" },
    { error: new TaskSkippedError("Attempt was replaced"), expectedStatus: "SKIPPED" },
    {
      error: new Prisma.PrismaClientKnownRequestError("Record not found", {
        code: "P2025",
        clientVersion: "test",
      }),
      expectedStatus: "FAILED",
    },
  ])("records $expectedStatus when capture does not complete", async ({ error, expectedStatus }) => {
    const { client, attendanceService, finishTask, task, runTask } = createFixture()
    attendanceService.executeChargeAttendeeTask.mockRejectedValue(error)

    await runTask()

    expect(client.$transaction).not.toHaveBeenCalled()
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, expectedStatus)
  })

  it.each(["P2024", "P2028", "P2034"])("reschedules a pool merge after Prisma error %s", async (code) => {
    const error = new Prisma.PrismaClientKnownRequestError("Transaction failed", {
      code,
      clientVersion: "test",
    })
    const { client, attendanceService, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.MERGE_ATTENDANCE_POOLS.type
    )
    attendanceService.executeMergeEventPoolsTask.mockRejectedValue(error)

    await runTask()

    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "PENDING")
  })

  it("retries a transactional completion check after a Stripe timeout", async () => {
    const { client, transactionHandle, attendanceService, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.VERIFY_ATTENDANCE_COMPLETION.type
    )
    const timeout = new Stripe.errors.StripeConnectionError({ message: "Request timed out" })
    attendanceService.executeVerifyAttendanceCompletionTask.mockRejectedValue(timeout)

    await runTask()

    expect(client.$transaction).toHaveBeenCalledOnce()
    expect(attendanceService.executeVerifyAttendanceCompletionTask).toHaveBeenCalledExactlyOnceWith(transactionHandle, {
      attendeeId: "attendee",
    })
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "PENDING")
  })

  it("does not replay feedback emails after a transaction timeout", async () => {
    const { client, attendanceService, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.SEND_FEEDBACK_FORM_EMAILS.type
    )
    const timeout = new Prisma.PrismaClientKnownRequestError("Transaction expired", {
      code: "P2028",
      clientVersion: "test",
    })
    attendanceService.executeSendFeedbackFormLinkEmailsRecurringTask.mockRejectedValue(timeout)

    await runTask()

    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "FAILED")
  })

  it("opens prepared checkouts outside a transaction through the payment workflow", async () => {
    const { client, paymentWorkflowService, finishTask, task, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    paymentWorkflowService.openCheckout.mockResolvedValue(mock<PaymentRecord>({ attendeeId: "attendee" }))

    await runTask()

    expect(client.$transaction).not.toHaveBeenCalled()
    expect(paymentWorkflowService.openCheckout).toHaveBeenCalledExactlyOnceWith(client, "attempt")
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "COMPLETED")
  })

  it("retries checkout if updating the attendee fails after Stripe creates the session", async () => {
    const { client, paymentWorkflowService, finishTask, task, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    paymentWorkflowService.openCheckout.mockRejectedValue(new Error("Could not update attendee"))

    await runTask()

    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "PENDING")
  })

  it("does not execute or acknowledge a checkout claimed by another worker", async () => {
    const { discoveryService, paymentWorkflowService, finishTask, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    discoveryService.claimNextTask.mockReset().mockResolvedValue(null)

    await runTask()

    expect(paymentWorkflowService.openCheckout).not.toHaveBeenCalled()
    expect(finishTask).not.toHaveBeenCalled()
  })

  it("keeps attendance pool changes inside a transaction", async () => {
    const { client, transactionHandle, attendanceService, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.MERGE_ATTENDANCE_POOLS.type
    )

    await runTask()

    expect(client.$transaction).toHaveBeenCalledOnce()
    expect(attendanceService.executeMergeEventPoolsTask).toHaveBeenCalledExactlyOnceWith(transactionHandle, {
      attendanceId: "attendance",
    })
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "COMPLETED")
  })
})
