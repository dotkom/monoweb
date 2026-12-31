import { type DBClient, type DBHandle, Prisma } from "@dotkomonline/db"
import Stripe from "stripe"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import type { Configuration } from "../../configuration"
import { InvalidArgumentError, TaskSkippedError } from "../../error"
import type { PaymentLedgerService } from "../payment/payment-ledger-service"
import { getPaymentWorkflowService } from "../payment/payment-workflow-service"
import type { PaymentRecord, PaymentView } from "../payment/payment"
import type { Attendance, Attendee } from "./attendance"
import type { AttendancePaymentService } from "./attendance-payment-service"
import type { AttendanceRepository } from "./attendance-repository"
import type { EventService } from "./event-service"
import { getAttendanceService } from "./attendance-service"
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
  const attendanceRepository = mock<AttendanceRepository>()
  const attendancePaymentService = mock<AttendancePaymentService>()
  const eventService = mock<EventService>()
  const attendanceService = getAttendanceService(
    mock(),
    attendanceRepository,
    mock(),
    mock(),
    mock(),
    mock(),
    attendancePaymentService,
    eventService,
    mock(),
    mock(),
    mock(),
    mock(),
    mock()
  )
  const paymentLedgerService = mock<PaymentLedgerService>()
  const onPaymentChanged = vi.fn<(handle: DBHandle, payment: PaymentRecord) => Promise<void>>()
  const paymentWorkflowService = getPaymentWorkflowService(paymentLedgerService, onPaymentChanged)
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

  const payment = mock<PaymentView>({ id: "payment", attemptId: "attempt", status: "AUTHORIZED" })
  const attendee = mock<Attendee>({ id: "attendee", completionDeadline: null, payment })
  attendanceRepository.findAttendanceByAttendeeId.mockResolvedValue(mock<Attendance>({ attendees: [attendee] }))
  attendancePaymentService.syncPayment.mockResolvedValue(payment)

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
    attendanceRepository,
    attendancePaymentService,
    attendee,
    eventService,
    paymentLedgerService,
    onPaymentChanged,
    finishTask,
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
    const { client, paymentLedgerService, pendingTasks, task, runTask, finishTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    const completionTask: ClaimedTask = { ...task, id: "deadline", type: "VERIFY_ATTENDANCE_COMPLETION" }
    const checkout = Promise.withResolvers<PaymentRecord>()
    pendingTasks.push(completionTask)
    paymentLedgerService.startCheckout.mockReturnValue(checkout.promise)

    setTimeout(() => checkout.resolve(mock<PaymentRecord>()), 150)

    await runTask(2)

    expect(finishTask.mock.calls).toEqual([
      [client, task, "COMPLETED"],
      [client, completionTask, "COMPLETED"],
    ])
  })

  it("captures payments without an enclosing transaction and marks the task completed", async () => {
    const { client, attendancePaymentService, finishTask, task, runTask } = createFixture()

    await runTask()

    expect(client.$transaction).not.toHaveBeenCalled()
    expect(attendancePaymentService.capture).toHaveBeenCalledExactlyOnceWith(client, "payment")
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "COMPLETED")
  })

  it.each([
    {
      error: new Stripe.errors.StripeConnectionError({ type: "api_error", message: "Timeout" }),
      expectedStatus: "PENDING",
    },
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
    const { client, attendancePaymentService, finishTask, task, runTask } = createFixture()
    attendancePaymentService.capture.mockRejectedValue(error)

    await runTask()

    expect(client.$transaction).not.toHaveBeenCalled()
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, expectedStatus)
  })

  it.each(["P2024", "P2028", "P2034"])("reschedules a pool merge after Prisma error %s", async (code) => {
    const error = new Prisma.PrismaClientKnownRequestError("Transaction failed", {
      code,
      clientVersion: "test",
    })
    const { client, finishTask, task, runTask } = createFixture(ATTENDANCE_TASKS.MERGE_ATTENDANCE_POOLS.type)
    client.$transaction.mockRejectedValueOnce(error)

    await runTask()

    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "PENDING")
  })

  it.each([
    new Stripe.errors.StripeConnectionError({ type: "api_error", message: "Request timed out" }),
    new Stripe.errors.StripeAPIError({ type: "api_error", message: "Server error" }),
    new Stripe.errors.StripeRateLimitError({ type: "rate_limit_error", message: "Too many requests" }),
  ])("retries a transactional completion check after %s", async (error) => {
    const { client, transactionHandle, attendancePaymentService, attendee, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.VERIFY_ATTENDANCE_COMPLETION.type
    )
    attendee.completionDeadline = new Date(0)
    attendancePaymentService.syncPayment.mockRejectedValue(error)

    await runTask()

    expect(client.$transaction).toHaveBeenCalledOnce()
    expect(attendancePaymentService.syncPayment).toHaveBeenCalledExactlyOnceWith(transactionHandle, "payment")
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "PENDING")
  })

  it("does not retry a database timeout unless the service requests it", async () => {
    const { client, eventService, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.SEND_FEEDBACK_FORM_EMAILS.type
    )
    const timeout = new Prisma.PrismaClientKnownRequestError("Transaction expired", {
      code: "P2028",
      clientVersion: "test",
    })
    eventService.findEvents.mockRejectedValue(timeout)

    await runTask()

    expect(eventService.findEvents).toHaveBeenCalledOnce()
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "FAILED")
  })

  it("opens prepared checkouts outside a transaction through the payment workflow", async () => {
    const { client, paymentLedgerService, finishTask, task, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    paymentLedgerService.startCheckout.mockResolvedValue(mock<PaymentRecord>({ attendeeId: "attendee" }))

    await runTask()

    expect(client.$transaction).not.toHaveBeenCalled()
    expect(paymentLedgerService.startCheckout).toHaveBeenCalledExactlyOnceWith(client, "attempt")
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "COMPLETED")
  })

  it("retries checkout if updating the attendee fails after Stripe creates the session", async () => {
    const { client, paymentLedgerService, onPaymentChanged, finishTask, task, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    paymentLedgerService.startCheckout.mockResolvedValue(mock<PaymentRecord>())
    onPaymentChanged.mockRejectedValue(new Error("Could not update attendee"))

    await runTask()

    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "PENDING")
  })

  it.each([
    { error: new InvalidArgumentError("Invalid attempt"), expectedStatus: "FAILED" },
    { error: new TaskSkippedError("Attempt was replaced"), expectedStatus: "SKIPPED" },
  ])("records $expectedStatus for a checkout that cannot be retried", async ({ error, expectedStatus }) => {
    const { client, paymentLedgerService, finishTask, task, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    paymentLedgerService.startCheckout.mockRejectedValue(error)

    await runTask()

    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, expectedStatus)
  })

  it("fails an invalid checkout payload without calling the workflow or retrying", async () => {
    const { client, paymentLedgerService, finishTask, task, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    task.payload = {}

    await runTask()

    expect(paymentLedgerService.startCheckout).not.toHaveBeenCalled()
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "FAILED")
  })

  it("does not execute or acknowledge a checkout claimed by another worker", async () => {
    const { discoveryService, paymentLedgerService, finishTask, runTask } = createFixture(
      PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT.type
    )
    discoveryService.claimNextTask.mockReset().mockResolvedValue(null)

    await runTask()

    expect(paymentLedgerService.startCheckout).not.toHaveBeenCalled()
    expect(finishTask).not.toHaveBeenCalled()
  })

  it("keeps attendance pool changes inside a transaction", async () => {
    const { client, transactionHandle, attendanceRepository, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.MERGE_ATTENDANCE_POOLS.type
    )
    attendanceRepository.findAttendanceById.mockResolvedValue(mock<Attendance>({ pools: [] }))

    await runTask()

    expect(client.$transaction).toHaveBeenCalledOnce()
    expect(attendanceRepository.findAttendanceById).toHaveBeenCalledExactlyOnceWith(transactionHandle, "attendance")
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "COMPLETED")
  })

  it("retries failed registration setup without releasing the reserved seat", async () => {
    const { client, transactionHandle, attendanceRepository, finishTask, task, runTask } = createFixture(
      ATTENDANCE_TASKS.FINALIZE_ATTENDEE_REGISTRATION.type
    )
    const payload = {
      attendeeId: "attendee",
      registeredAt: "2026-11-14T10:00:00Z",
    }
    task.payload = payload
    attendanceRepository.findAttendeeWithAttendance.mockRejectedValue(new Error("Payment unavailable"))

    await runTask()

    expect(client.$transaction).toHaveBeenCalledOnce()
    expect(attendanceRepository.findAttendeeWithAttendance).toHaveBeenCalledExactlyOnceWith(
      transactionHandle,
      "attendee"
    )
    expect(finishTask).toHaveBeenCalledExactlyOnceWith(client, task, "PENDING")
  })
})
