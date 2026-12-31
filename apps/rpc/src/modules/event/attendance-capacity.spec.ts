import { EventEmitter } from "node:events"
import type { DBClient, DBHandle } from "@dotkomonline/db"
import { addDays, addHours, subHours } from "date-fns"
import { mock, mockDeep } from "vitest-mock-extended"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RetryableTaskError, TaskSkippedError } from "../../error"
import type { TRPCContext } from "../../trpc"
import { attendanceRouter } from "./attendance-router"
import type { Configuration } from "../../configuration"
import type { NotificationService } from "../notification/notification-service"
import { ATTENDANCE_NOTIFICATIONS } from "../notification/definitions/attendance"
import { emails } from "../email/email-template"
import type { FeedbackFormAnswerService } from "../feedback-form/feedback-form-answer-service"
import type { FeedbackFormService } from "../feedback-form/feedback-form-service"
import type { MarkService } from "../mark/mark-service"
import type { PersonalMarkService } from "../mark/personal-mark-service"
import type { PaymentView } from "../payment/payment"
import type { InferTaskData } from "../task/task-definition"
import { ATTENDANCE_TASKS } from "./attendance-tasks"
import type { TaskSchedulingService } from "../task/task-scheduling-service"
import type { User } from "../user/user"
import type { UserService } from "../user/user-service"
import type { Attendance, AttendancePool, Attendee } from "./attendance"
import type { AttendancePaymentService } from "./attendance-payment-service"
import type { AttendanceRepository } from "./attendance-repository"
import { getAttendanceService } from "./attendance-service"
import type { Event } from "./event"
import type { EventService } from "./event-service"

const REGISTRATION_TIMESTAMP = "2026-10-24T12:00:00.000+00:00"
const CURRENT_TIME = new Date(REGISTRATION_TIMESTAMP)

function createAttendee(id: string, overrides: Partial<Attendee> = {}): Attendee {
  return mock<Attendee>({
    id,
    attendanceId: "attendance",
    attendancePoolId: "pool",
    userId: id,
    registeredAt: null,
    registrationPoolDelayHours: null,
    registrationMarkDelayHours: null,
    adminRegisteredByUserId: null,
    registrationEligibleAt: subHours(CURRENT_TIME, 1),
    attendedAt: null,
    userGrade: 1,
    selections: [],
    completionDeadline: null,
    payment: null,
    user: mock<User>({ id, name: id, email: `${id}@example.com` }),
    ...overrides,
  })
}

function createService(overrides: Partial<Attendance> = {}) {
  const handle = mockDeep<DBClient>()
  handle.$transaction.mockImplementation(async (operation) => operation(handle))
  const attendanceRepository = mockDeep<AttendanceRepository>()
  const taskSchedulingService = mockDeep<TaskSchedulingService>()
  const eventService = mockDeep<EventService>()
  const attendancePaymentService = mockDeep<AttendancePaymentService>()
  const notificationService = mockDeep<NotificationService>()
  const eventEmitter = new EventEmitter()
  const pendingFinalizations: InferTaskData<typeof ATTENDANCE_TASKS.FINALIZE_ATTENDEE_REGISTRATION>[] = []
  const pool = mock<AttendancePool>({
    id: "pool",
    attendanceId: "attendance",
    title: "Pool",
    capacity: 1,
    yearCriteria: [1, 2, 3, 4, 5],
    mergeDelayHours: null,
    taskId: null,
  })
  const attendance = mock<Attendance>({
    id: "attendance",
    registerStart: subHours(CURRENT_TIME, 2),
    deregisterDeadline: addDays(CURRENT_TIME, 2),
    attendancePrice: null,
    pools: [pool],
    attendees: [
      createAttendee("registered", { registeredAt: CURRENT_TIME }),
      createAttendee("third", { registrationEligibleAt: subHours(CURRENT_TIME, 1) }),
      createAttendee("first", { registrationEligibleAt: subHours(CURRENT_TIME, 3) }),
      createAttendee("second", { registrationEligibleAt: subHours(CURRENT_TIME, 2) }),
    ],
    ...overrides,
  })

  attendanceRepository.findAttendanceByPoolId.mockImplementation(async () => ({
    ...attendance,
    pools: [{ ...pool }],
  }))
  attendanceRepository.findAttendanceById.mockImplementation(async () => attendance)
  attendanceRepository.findAttendancePoolById.mockResolvedValue(pool)
  attendanceRepository.findAttendeeById.mockImplementation(
    async (_handle, id) => attendance.attendees.find((attendee) => attendee.id === id) ?? null
  )
  attendanceRepository.findAttendeeWithAttendance.mockImplementation(async (_handle, id) => {
    const attendee = attendance.attendees.find((candidate) => candidate.id === id)

    if (attendee === undefined) {
      return null
    }

    return Object.assign(attendee, {
      attendance: {
        attendancePrice: attendance.attendancePrice,
        deregisterDeadline: attendance.deregisterDeadline,
      },
    })
  })
  attendanceRepository.updateAttendancePoolById.mockImplementation(async (_handle, _poolId, taskId, data) => {
    Object.assign(pool, data, { taskId })

    return { ...pool }
  })
  eventService.getByAttendanceId.mockResolvedValue(
    mock<Event>({
      id: "event",
      title: "Event",
      hostingGroups: [],
      description: "<p>Welcome!</p>",
      start: addDays(CURRENT_TIME, 3),
      end: addHours(addDays(CURRENT_TIME, 3), 1),
      locationAddress: null,
      locationTitle: null,
      locationLink: null,
      createdAt: CURRENT_TIME,
      updatedAt: CURRENT_TIME,
    })
  )
  attendancePaymentService.prepareCheckout.mockResolvedValue(
    mock<PaymentView>({
      id: "payment",
      status: "UNPAID",
      attemptId: "attempt",
      canStartCheckout: true,
      isRequirementSatisfied: false,
      isCheckoutPending: true,
    })
  )
  taskSchedulingService.scheduleManyAt.mockImplementation(async (_handle, _definition, data) => {
    for (const payload of data) {
      pendingFinalizations.push(ATTENDANCE_TASKS.FINALIZE_ATTENDEE_REGISTRATION.getSchema().parse(payload))
    }
  })
  attendanceRepository.registerAttendees.mockImplementation(async (_handle, _poolId, attendeeIds, registeredAt) => {
    const promotedAttendees = attendance.attendees.filter((attendee) => {
      return attendeeIds.includes(attendee.id) && attendee.registeredAt === null
    })

    for (const attendee of promotedAttendees) {
      attendee.registeredAt = registeredAt
    }

    return promotedAttendees.map((attendee) => attendee.id)
  })
  const attendanceService = getAttendanceService(
    eventEmitter,
    attendanceRepository,
    taskSchedulingService,
    mockDeep<UserService>(),
    mockDeep<MarkService>(),
    mockDeep<PersonalMarkService>(),
    attendancePaymentService,
    eventService,
    mockDeep<FeedbackFormService>(),
    mockDeep<FeedbackFormAnswerService>(),
    mock<Configuration>({ WEB_PUBLIC_ORIGIN: "https://example.com" }),
    mock(),
    notificationService
  )

  async function runScheduledFinalizations() {
    for (const reservation of pendingFinalizations.splice(0)) {
      await attendanceService.executeFinalizeAttendeeRegistrationTask(handle, reservation)
    }
  }

  return {
    handle,
    attendance,
    pool,
    attendanceService,
    attendanceRepository,
    taskSchedulingService,
    attendancePaymentService,
    notificationService,
    eventEmitter,
    runScheduledFinalizations,
    pendingFinalizations,
    eventService,
  }
}

describe("filling added event capacity from the queue", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(CURRENT_TIME)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("claims all added seats in queue order before any background work runs", async () => {
    const {
      handle,
      pool,
      attendance,
      attendanceService,
      attendanceRepository,
      taskSchedulingService,
      attendancePaymentService,
      notificationService,
    } = createService({ attendancePrice: 100 })

    const result = await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 3 }, true)

    expect(attendanceRepository.registerAttendees).toHaveBeenCalledExactlyOnceWith(
      handle,
      pool.id,
      ["first", "second"],
      CURRENT_TIME
    )
    expect(
      attendance.attendees.filter((attendee) => attendee.registeredAt !== null).map((attendee) => attendee.id)
    ).toEqual(["registered", "first", "second"])
    expect(taskSchedulingService.scheduleManyAt).toHaveBeenCalledExactlyOnceWith(
      handle,
      ATTENDANCE_TASKS.FINALIZE_ATTENDEE_REGISTRATION,
      [
        { attendeeId: "first", registeredAt: REGISTRATION_TIMESTAMP },
        { attendeeId: "second", registeredAt: REGISTRATION_TIMESTAMP },
      ],
      CURRENT_TIME
    )
    expect(taskSchedulingService.scheduleAt).not.toHaveBeenCalled()
    expect(attendancePaymentService.prepareCheckout).not.toHaveBeenCalled()
    expect(notificationService.send).not.toHaveBeenCalled()
    expect(result.registerChanges.map((change) => change.attendee.id)).toEqual(["first", "second"])
    expect(result.registerChanges.every((change) => change.poolOccupancies[0].registeredCount === 3)).toBe(true)
    expect(result.registerChanges[0].poolOccupancies[0]).toMatchObject({ capacity: 3, isPoolFull: true })
  })

  it.each([false, undefined])("leaves the queue unchanged when fillAddedSeats is %s", async (fillAddedSeats) => {
    const { handle, pool, attendanceService, attendanceRepository, taskSchedulingService } = createService()

    const result = await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 3 }, fillAddedSeats)

    expect(attendanceRepository.registerAttendees).not.toHaveBeenCalled()
    expect(taskSchedulingService.scheduleManyAt).not.toHaveBeenCalled()
    expect(result.registerChanges).toEqual([])
  })

  it.each([
    [2, 2],
    [2, 1],
    [0, 2],
    [0, 0],
  ])("does not promote when capacity changes from %s to %s", async (previousCapacity, capacity) => {
    const { handle, pool, attendanceService, attendanceRepository } = createService()
    pool.capacity = previousCapacity

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity }, true)

    expect(attendanceRepository.registerAttendees).not.toHaveBeenCalled()
  })

  it("only fills the seats added by the capacity increase", async () => {
    const { handle, pool, attendanceService, attendanceRepository } = createService()
    pool.capacity = 3

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 4 }, true)

    expect(attendanceRepository.registerAttendees).toHaveBeenCalledExactlyOnceWith(
      handle,
      pool.id,
      ["first"],
      CURRENT_TIME
    )
  })

  it("only promotes eligible attendees in the edited pool", async () => {
    const { handle, pool, attendance, attendanceService, attendanceRepository } = createService()
    attendance.attendees.unshift(
      createAttendee("other-pool", {
        attendancePoolId: "other-pool",
        registrationEligibleAt: subHours(CURRENT_TIME, 5),
      }),
      createAttendee("delayed", { registrationEligibleAt: addHours(CURRENT_TIME, 1) })
    )

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 10 }, true)

    expect(attendanceRepository.registerAttendees).toHaveBeenCalledExactlyOnceWith(
      handle,
      pool.id,
      ["first", "second", "third"],
      CURRENT_TIME
    )
  })

  it("respects existing admin registrations above capacity", async () => {
    const { handle, pool, attendance, attendanceService, attendanceRepository } = createService()
    attendance.attendees.push(createAttendee("extra", { registeredAt: CURRENT_TIME }))

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 3 }, true)

    expect(attendanceRepository.registerAttendees).toHaveBeenCalledExactlyOnceWith(
      handle,
      pool.id,
      ["first"],
      CURRENT_TIME
    )
  })

  it("promotes the entire eligible queue when capacity becomes unlimited", async () => {
    const { handle, pool, attendanceService, attendanceRepository } = createService()

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 0 }, true)

    expect(attendanceRepository.registerAttendees).toHaveBeenCalledExactlyOnceWith(
      handle,
      pool.id,
      ["first", "second", "third"],
      CURRENT_TIME
    )
  })

  it("starts the payment deadline at worker execution, preserving the earlier registration time", async () => {
    const {
      handle,
      pool,
      attendance,
      attendanceService,
      attendanceRepository,
      taskSchedulingService,
      attendancePaymentService,
      notificationService,
      eventEmitter,
      runScheduledFinalizations,
    } = createService({ attendancePrice: 100 })
    const registerChange = vi.fn()
    eventEmitter.on("attendance:register-change", registerChange)
    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 2 }, true)

    const workerTime = addHours(CURRENT_TIME, 1)
    vi.setSystemTime(workerTime)
    await runScheduledFinalizations()

    expect(attendance.attendees.find((attendee) => attendee.id === "first")?.registeredAt).toEqual(CURRENT_TIME)
    expect(attendancePaymentService.prepareCheckout).toHaveBeenCalledWith(
      handle,
      expect.objectContaining({
        attendee: expect.objectContaining({ id: "first" }),
        captureMode: "MANUAL",
      })
    )
    expect(attendanceRepository.updateAttendeeCompletionDeadline).toHaveBeenCalledWith(
      handle,
      "first",
      addHours(workerTime, 24)
    )
    expect(taskSchedulingService.scheduleAt).toHaveBeenCalledWith(
      handle,
      ATTENDANCE_TASKS.VERIFY_ATTENDANCE_COMPLETION,
      { attendeeId: "first" },
      addHours(workerTime, 24)
    )
    expect(notificationService.send).toHaveBeenCalledExactlyOnceWith(
      handle,
      expect.objectContaining({
        recipientUserIds: ["first"],
        definition: ATTENDANCE_NOTIFICATIONS.ATTENDANCE_REGISTRATION_FROM_QUEUE,
      })
    )
    const registration = notificationService.send.mock.calls[0][1]
    const email = registration.definition.getEmail?.(registration.data, "https://example.com")

    expect(email?.definition).toBe(emails.EVENT_ATTENDANCE)
    expect(email?.attachments?.[0]).toMatchObject({
      filename: "event.ics",
      contentType: "text/calendar; charset=utf-8",
    })
    expect(registerChange.mock.lastCall?.[0].attendee.payment).toMatchObject({ id: "payment", isCheckoutPending: true })
  })

  it.each([
    "AUTHORIZED",
    "PAID",
    "WAIVED",
    "UNPAID",
  ] as const)("preserves an existing %s payment and its deadline", async (status) => {
    const payment = mock<PaymentView>({
      id: "existing",
      status,
      attemptId: "existing-attempt",
      isRequirementSatisfied: status !== "UNPAID",
      canStartCheckout: status === "UNPAID",
    })
    const completionDeadline = addHours(CURRENT_TIME, 1)
    const {
      handle,
      pool,
      attendanceService,
      attendanceRepository,
      attendancePaymentService,
      runScheduledFinalizations,
    } = createService({
      attendancePrice: 100,
      attendees: [createAttendee("first", { payment, completionDeadline })],
    })

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 2 }, true)
    await runScheduledFinalizations()

    expect(attendancePaymentService.prepareCheckout).not.toHaveBeenCalled()
    expect(attendanceRepository.updateAttendeeCompletionDeadline).not.toHaveBeenCalled()
  })

  it.each(["removed", "queued", "replaced"])("skips follow-up work when the registration is %s", async (state) => {
    const {
      handle,
      pool,
      attendance,
      attendanceService,
      attendancePaymentService,
      notificationService,
      runScheduledFinalizations,
    } = createService({ attendancePrice: 100 })
    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 2 }, true)
    const attendee = attendance.attendees.find((existingAttendee) => existingAttendee.id === "first")

    if (attendee === undefined) {
      throw new Error("Missing promoted attendee")
    }

    if (state === "removed") {
      attendance.attendees = attendance.attendees.filter((existingAttendee) => existingAttendee.id !== attendee.id)
    } else {
      attendee.registeredAt = state === "queued" ? null : addHours(CURRENT_TIME, 1)
    }

    await expect(runScheduledFinalizations()).rejects.toThrow(TaskSkippedError)
    expect(attendancePaymentService.prepareCheckout).not.toHaveBeenCalled()
    expect(notificationService.send).not.toHaveBeenCalled()
  })

  it("does not release bulk claims if payment setup fails", async () => {
    const {
      handle,
      pool,
      attendance,
      attendanceService,
      attendancePaymentService,
      notificationService,
      runScheduledFinalizations,
    } = createService({ attendancePrice: 100 })
    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 3 }, true)
    attendancePaymentService.prepareCheckout.mockRejectedValue(new Error("Payment unavailable"))

    await expect(runScheduledFinalizations()).rejects.toThrow("Payment unavailable")
    expect(attendance.attendees.filter((attendee) => attendee.registeredAt !== null)).toHaveLength(3)
    expect(notificationService.send).not.toHaveBeenCalled()
  })

  it.each([
    false,
    true,
  ])("publishes promotions only after a successful commit (commit fails: %s)", async (isCommitFailure) => {
    const { handle, pool, attendanceService, eventService, eventEmitter } = createService()
    handle.auditTransaction.create.mockResolvedValue(mock({ id: "audit" }))
    const registerChange = vi.fn()
    eventEmitter.on("attendance:register-change", registerChange)
    const context = {
      principal: { subject: "admin", affiliations: new Map(), scopes: new Set() },
      attendanceService,
      eventService,
      eventEmitter,
      addAuthorizationGuard: vi.fn(),
      prisma: {
        $transaction: async (callback: (transactionHandle: DBHandle) => Promise<unknown>) => {
          const result = await callback(handle)
          expect(registerChange).not.toHaveBeenCalled()

          if (isCommitFailure) {
            throw new Error("Commit failed")
          }

          return result
        },
      },
    } as unknown as TRPCContext
    const request = attendanceRouter
      .createCaller(context)
      .updatePool({ id: pool.id, input: { capacity: 3 }, fillAddedSeats: true })

    if (isCommitFailure) {
      await expect(request).rejects.toThrow("Commit failed")
      expect(registerChange).not.toHaveBeenCalled()
    } else {
      await expect(request).resolves.toMatchObject({ capacity: 3 })
      expect(registerChange).toHaveBeenCalledTimes(2)
      expect(registerChange.mock.calls.map(([change]) => change.poolOccupancies[0].registeredCount)).toEqual([3, 3])
    }
  })

  it.each([
    "registered",
    "removed",
  ])("skips someone %s by another request while claiming the remaining seats", async (state) => {
    const { handle, pool, attendance, attendanceService, attendanceRepository, pendingFinalizations } = createService()
    const concurrentRegistrationTime = subHours(CURRENT_TIME, 1)
    const firstAttendee = attendance.attendees.find((attendee) => attendee.id === "first")

    if (firstAttendee === undefined) {
      throw new Error("Missing queued attendee")
    }

    attendanceRepository.updateAttendancePoolById.mockImplementationOnce(async (_handle, _poolId, taskId, data) => {
      Object.assign(pool, data, { taskId })

      if (state === "registered") {
        firstAttendee.registeredAt = concurrentRegistrationTime
      } else {
        attendance.attendees = attendance.attendees.filter((attendee) => attendee.id !== firstAttendee.id)
      }

      return { ...pool }
    })

    const result = await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 3 }, true)

    expect(result.registerChanges.map((change) => change.attendee.id)).toEqual(["second"])
    expect(pendingFinalizations).toEqual([{ attendeeId: "second", registeredAt: REGISTRATION_TIMESTAMP }])
    expect(result.registerChanges[0].poolOccupancies[0].registeredCount).toBe(state === "registered" ? 3 : 2)
    expect(firstAttendee.registeredAt).toEqual(state === "registered" ? concurrentRegistrationTime : null)
  })

  it("does not schedule tasks or broadcast changes when nobody was registered", async () => {
    const { handle, pool, attendanceService, attendanceRepository, taskSchedulingService } = createService()
    attendanceRepository.registerAttendees.mockResolvedValueOnce([])

    const result = await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 3 }, true)

    expect(result.pool.capacity).toBe(3)
    expect(result.registerChanges).toEqual([])
    expect(taskSchedulingService.scheduleManyAt).not.toHaveBeenCalled()
  })

  it("claims successive seats across capacity increases before the worker runs", async () => {
    const { handle, pool, attendanceService, attendanceRepository } = createService()

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 2 }, true)
    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 3 }, true)

    expect(attendanceRepository.registerAttendees.mock.calls.map(([, , attendeeIds]) => attendeeIds)).toEqual([
      ["first"],
      ["second"],
    ])
  })

  it("ignores old reservation jobs for attendees whose seats were already claimed", async () => {
    const { handle, pool, attendanceService, notificationService } = createService()
    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 2 }, true)

    await attendanceService.executeReserveAttendeeTask(handle, { attendanceId: "attendance", attendeeId: "first" })

    expect(notificationService.send).not.toHaveBeenCalled()
  })

  it("retries a failed confirmation without restarting payment or extending its deadline", async () => {
    const fixture = createService({ attendancePrice: 100 })
    const { attendanceService, pool, handle, notificationService, attendancePaymentService } = fixture
    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 2 }, true)

    const [task] = fixture.pendingFinalizations
    const error = new Error("Queue unavailable")
    notificationService.send.mockRejectedValueOnce(error)

    const finalization = attendanceService.executeFinalizeAttendeeRegistrationTask(handle, task)
    await expect(finalization).rejects.toBeInstanceOf(RetryableTaskError)
    await expect(finalization).rejects.toHaveProperty("cause", error)

    await attendanceService.executeFinalizeAttendeeRegistrationTask(handle, task)

    expect(notificationService.send).toHaveBeenCalledTimes(2)
    expect(attendancePaymentService.prepareCheckout).toHaveBeenCalledOnce()
    expect(fixture.attendanceRepository.updateAttendeeCompletionDeadline).toHaveBeenCalledOnce()
  })

  it("starts payment for a refunded attendee who still has a payment completion requirement", async () => {
    const { handle, pool, attendanceService, attendancePaymentService, runScheduledFinalizations } = createService({
      attendancePrice: 100,
      attendees: [
        createAttendee("first", {
          payment: mock<PaymentView>({
            id: "existing",
            status: "REFUNDED",
            attemptId: "refunded-attempt",
            isRequirementSatisfied: false,
            canStartCheckout: true,
          }),
          completionDeadline: addHours(CURRENT_TIME, 1),
        }),
      ],
    })

    await attendanceService.updateAttendancePool(handle, pool.id, { capacity: 2 }, true)
    await runScheduledFinalizations()

    expect(attendancePaymentService.prepareCheckout).toHaveBeenCalledTimes(1)
  })
})
