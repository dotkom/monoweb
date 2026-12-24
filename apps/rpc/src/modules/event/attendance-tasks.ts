import { z } from "zod"
import type { AttendanceService } from "./attendance-service"
import { createTaskDefinition, createTaskHandler, type TaskHandlers } from "../task/task-definition"
import { AttendanceSchema, AttendeeSchema } from "./attendance"
import { FeedbackFormSchema } from "../feedback-form/feedback-form"

export const ATTENDANCE_TASKS = {
  FINALIZE_ATTENDEE_REGISTRATION: createTaskDefinition({
    type: "FINALIZE_ATTENDEE_REGISTRATION",
    getSchema: () =>
      z.object({
        attendeeId: AttendeeSchema.shape.id,
        registeredAt: z.iso.datetime({ offset: true }),
      }),
  }),
  RESERVE_ATTENDEE: createTaskDefinition({
    type: "RESERVE_ATTENDEE",
    isHighPriority: true,
    getSchema: () =>
      z.object({
        attendeeId: AttendeeSchema.shape.id,
        attendanceId: AttendanceSchema.shape.id,
      }),
  }),
  MERGE_ATTENDANCE_POOLS: createTaskDefinition({
    type: "MERGE_ATTENDANCE_POOLS",
    isHighPriority: true,
    getSchema: () =>
      z.object({
        attendanceId: AttendanceSchema.shape.id,
      }),
  }),
  VERIFY_ATTENDANCE_COMPLETION: createTaskDefinition({
    type: "VERIFY_ATTENDANCE_COMPLETION",
    isHighPriority: true,
    getSchema: () =>
      z.object({
        attendeeId: AttendeeSchema.shape.id,
      }),
  }),
  VERIFY_FEEDBACK_ANSWERED: createTaskDefinition({
    type: "VERIFY_FEEDBACK_ANSWERED",
    getSchema: () =>
      z.object({
        feedbackFormId: FeedbackFormSchema.shape.id,
      }),
  }),
  SEND_FEEDBACK_FORM_EMAILS: createTaskDefinition({
    type: "SEND_FEEDBACK_FORM_EMAILS",
    getSchema: () => z.object({}),
  }),
  VERIFY_ATTENDEE_ATTENDED: createTaskDefinition({
    type: "VERIFY_ATTENDEE_ATTENDED",
    getSchema: () => z.object({}),
  }),
}

export function getAttendanceTaskHandlers(attendanceService: AttendanceService): TaskHandlers<typeof ATTENDANCE_TASKS> {
  return {
    FINALIZE_ATTENDEE_REGISTRATION: createTaskHandler(ATTENDANCE_TASKS.FINALIZE_ATTENDEE_REGISTRATION, (client, data) =>
      attendanceService.executeFinalizeAttendeeRegistrationTask(client, data)
    ),
    RESERVE_ATTENDEE: createTaskHandler(ATTENDANCE_TASKS.RESERVE_ATTENDEE, (client, data) =>
      attendanceService.executeReserveAttendeeTask(client, data)
    ),
    MERGE_ATTENDANCE_POOLS: createTaskHandler(ATTENDANCE_TASKS.MERGE_ATTENDANCE_POOLS, (client, data) =>
      attendanceService.executeMergeEventPoolsTask(client, data)
    ),
    VERIFY_ATTENDANCE_COMPLETION: createTaskHandler(ATTENDANCE_TASKS.VERIFY_ATTENDANCE_COMPLETION, (client, data) =>
      attendanceService.executeVerifyAttendanceCompletionTask(client, data)
    ),
    VERIFY_FEEDBACK_ANSWERED: createTaskHandler(ATTENDANCE_TASKS.VERIFY_FEEDBACK_ANSWERED, (client, data) =>
      attendanceService.executeVerifyFeedbackAnsweredTask(client, data)
    ),
    SEND_FEEDBACK_FORM_EMAILS: createTaskHandler(ATTENDANCE_TASKS.SEND_FEEDBACK_FORM_EMAILS, (client) =>
      attendanceService.executeSendFeedbackFormLinkEmailsRecurringTask(client)
    ),
    VERIFY_ATTENDEE_ATTENDED: createTaskHandler(ATTENDANCE_TASKS.VERIFY_ATTENDEE_ATTENDED, (client) =>
      attendanceService.executeVerifyAttendeeAttendedTaskRecurringTask(client)
    ),
  }
}
