import { z } from "zod"
import type { AttendanceService } from "../event/attendance-service"
import type { PaymentWorkflowService } from "./payment-workflow-service"
import { createTaskDefinition, createTaskHandler, type TaskHandlers } from "../task/task-definition"
import { AttendeeSchema } from "../event/attendance"
import { isTransientStripeError } from "./stripe-payment"

export const PAYMENT_TASKS = {
  CHARGE_ATTENDEE: createTaskDefinition({
    type: "CHARGE_ATTENDEE",
    isHighPriority: true,
    isTransientError: isTransientStripeError,
    getSchema: () =>
      z.object({
        attendeeId: AttendeeSchema.shape.id,
        paymentAttemptId: z.string(),
      }),
  }),
  OPEN_PAYMENT_CHECKOUT: createTaskDefinition({
    type: "OPEN_PAYMENT_CHECKOUT",
    canRestart: true,
    getSchema: () =>
      z.object({
        paymentAttemptId: z.string(),
      }),
  }),
}

export function getPaymentTaskHandlers(
  attendanceService: AttendanceService,
  paymentWorkflowService: PaymentWorkflowService
): TaskHandlers<typeof PAYMENT_TASKS> {
  return {
    CHARGE_ATTENDEE: createTaskHandler(PAYMENT_TASKS.CHARGE_ATTENDEE, (client, data) =>
      attendanceService.executeChargeAttendeeTask(client, data)
    ),
    OPEN_PAYMENT_CHECKOUT: createTaskHandler(PAYMENT_TASKS.OPEN_PAYMENT_CHECKOUT, async (client, data) => {
      await paymentWorkflowService.openCheckout(client, data.paymentAttemptId)
    }),
  }
}
