import type { EmailSendOptions } from "../email/email-service"
import type { emails } from "../email/email-template"
import type { UserId } from "../user/user"

type Templates = typeof emails

export type NotificationEmail = {
  [Type in keyof Templates]: Omit<EmailSendOptions<Templates[Type]>, "to" | "cc" | "bcc"> & {
    getRecipientData?(userId: UserId): EmailSendOptions<Templates[Type]>["data"] | undefined
  }
}[keyof Templates]
