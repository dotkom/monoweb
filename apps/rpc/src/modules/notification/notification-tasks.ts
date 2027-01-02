import type { DBHandle } from "@dotkomonline/db"
import { getCurrentUTC } from "@dotkomonline/utils"
import { InvalidArgumentError, RetryableTaskError } from "../../error"
import { EMAIL_RECIPIENT_BATCH_SIZE, EmailMessageSchema, type EmailService } from "../email/email-service"
import { DEFAULT_EMAIL_FROM_EMAIL_ADDRESS, emails } from "../email/email-template"
import { createTaskDefinition, createTaskHandler, type TaskHandlers } from "../task/task-definition"
import type { TaskSchedulingService } from "../task/task-scheduling-service"
import type { NotificationEmail } from "./notification-definition"

export const NOTIFICATION_TASKS = {
  SEND_NOTIFICATION_EMAIL: createTaskDefinition({
    type: "SEND_NOTIFICATION_EMAIL",
    getSchema: () => EmailMessageSchema,
  }),
}

export async function scheduleNotificationEmail(
  handle: DBHandle,
  scheduler: TaskSchedulingService,
  email: NotificationEmail,
  recipients: { email: string; userId?: string }[]
) {
  const { definition, getRecipientData, ...message } = email
  const base = {
    fromEmailAddress: DEFAULT_EMAIL_FROM_EMAIL_ADDRESS,
    replyTo: [],
    attachments: [],
    ...message,
    type: definition.type,
    to: [],
    cc: [],
  }
  const batches = []
  const addresses = []
  const seenAddresses = new Set<string>()

  for (const recipient of recipients) {
    if (seenAddresses.has(recipient.email)) {
      continue
    }

    seenAddresses.add(recipient.email)
    const data = recipient.userId === undefined ? undefined : getRecipientData?.(recipient.userId)

    if (data === undefined) {
      addresses.push(recipient.email)
    } else {
      batches.push({ ...base, data, bcc: [recipient.email] })
    }
  }

  // We schedule one task per batch so the worker can retry each SQS submission independently.
  for (let index = 0; index < addresses.length; index += EMAIL_RECIPIENT_BATCH_SIZE) {
    batches.push({
      ...base,
      bcc: addresses.slice(index, index + EMAIL_RECIPIENT_BATCH_SIZE),
    })
  }

  await scheduler.scheduleManyAt(handle, NOTIFICATION_TASKS.SEND_NOTIFICATION_EMAIL, batches, getCurrentUTC())
}

export function getNotificationTaskHandlers(emailService: EmailService): TaskHandlers<typeof NOTIFICATION_TASKS> {
  return {
    SEND_NOTIFICATION_EMAIL: createTaskHandler(NOTIFICATION_TASKS.SEND_NOTIFICATION_EMAIL, async (_client, message) => {
      const { type, ...options } = message

      try {
        await emailService.send({ ...options, definition: emails[type] })
      } catch (error) {
        if (error instanceof InvalidArgumentError) {
          throw error
        }

        throw new RetryableTaskError(error)
      }
    }),
  }
}
