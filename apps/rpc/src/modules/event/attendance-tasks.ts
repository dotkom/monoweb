import { z } from "zod"
import type { AttendanceService } from "./attendance-service"
import { createTaskDefinition, createTaskHandler, type TaskHandlers } from "../task/task-definition"
import { AttendanceSchema, AttendeeSchema } from "./attendance"
import { FeedbackFormSchema } from "../feedback-form/feedback-form"
import { isTransientStripeError } from "../payment/stripe-payment"

export const ATTENDANCE_TASKS = {
  RESERVE_ATTENDEE: createTaskDefinition({
    type: "RESERVE_ATTENDEE",
    isHighPriority: true,
    isTransientError: isTransientStripeError,
    getSchema: () =>
      z.object({
        attendeeId: AttendeeSchema.shape.id,
        attendanceId: AttendanceSchema.shape.id,
      }),
  }),
  MERGE_ATTENDANCE_POOLS: createTaskDefinition({
    type: "MERGE_ATTENDANCE_POOLS",
    isHighPriority: true,
    isTransientError: isTransientStripeError,
    getSchema: () =>
      z.object({
        attendanceId: AttendanceSchema.shape.id,
      }),
  }),
  VERIFY_ATTENDANCE_COMPLETION: createTaskDefinition({
    type: "VERIFY_ATTENDANCE_COMPLETION",
    isHighPriority: true,
    isTransientError: isTransientStripeError,
    getSchema: () =>
      z.object({
        attendeeId: AttendeeSchema.shape.id,
      }),
  }),
  VERIFY_FEEDBACK_ANSWERED: createTaskDefinition({
    type: "VERIFY_FEEDBACK_ANSWERED",
    canRetry: false,
    getSchema: () =>
      z.object({
        feedbackFormId: FeedbackFormSchema.shape.id,
      }),
  }),
  SEND_FEEDBACK_FORM_EMAILS: createTaskDefinition({
    type: "SEND_FEEDBACK_FORM_EMAILS",
    canRetry: false,
    getSchema: () => z.object({}),
  }),
  VERIFY_ATTENDEE_ATTENDED: createTaskDefinition({
    type: "VERIFY_ATTENDEE_ATTENDED",
    canRetry: false,
    getSchema: () => z.object({}),
  }),
}

export function getAttendanceTaskHandlers(attendanceService: AttendanceService): TaskHandlers<typeof ATTENDANCE_TASKS> {
  return {
    RESERVE_ATTENDEE: createTaskHandler(ATTENDANCE_TASKS.RESERVE_ATTENDEE, (client, data) =>
      client.$transaction((handle) => attendanceService.executeReserveAttendeeTask(handle, data))
    ),
    MERGE_ATTENDANCE_POOLS: createTaskHandler(ATTENDANCE_TASKS.MERGE_ATTENDANCE_POOLS, (client, data) =>
      client.$transaction((handle) => attendanceService.executeMergeEventPoolsTask(handle, data))
    ),
    VERIFY_ATTENDANCE_COMPLETION: createTaskHandler(ATTENDANCE_TASKS.VERIFY_ATTENDANCE_COMPLETION, (client, data) =>
      client.$transaction((handle) => attendanceService.executeVerifyAttendanceCompletionTask(handle, data))
    ),
    VERIFY_FEEDBACK_ANSWERED: createTaskHandler(ATTENDANCE_TASKS.VERIFY_FEEDBACK_ANSWERED, (client, data) =>
      client.$transaction((handle) => attendanceService.executeVerifyFeedbackAnsweredTask(handle, data))
    ),
    SEND_FEEDBACK_FORM_EMAILS: createTaskHandler(ATTENDANCE_TASKS.SEND_FEEDBACK_FORM_EMAILS, (client) =>
      client.$transaction((handle) => attendanceService.executeSendFeedbackFormLinkEmailsRecurringTask(handle))
    ),
    VERIFY_ATTENDEE_ATTENDED: createTaskHandler(ATTENDANCE_TASKS.VERIFY_ATTENDEE_ATTENDED, (client) =>
      client.$transaction((handle) => attendanceService.executeVerifyAttendeeAttendedTaskRecurringTask(handle))
    ),
  }
}
