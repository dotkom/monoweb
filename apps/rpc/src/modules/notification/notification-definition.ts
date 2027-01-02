import type { z } from "zod"
import type { EmailSendOptions } from "../email/email-service"
import type { emails } from "../email/email-template"
import type { GroupId } from "../group/group"
import type { UserId } from "../user/user"
import type {
  NotificationGlobalLink,
  NotificationRecipientSelection,
  NotificationSource,
  NotificationType,
} from "./notification"

type Templates = typeof emails

export type NotificationEmail = {
  [Type in keyof Templates]: Omit<EmailSendOptions<Templates[Type]>, "to" | "cc" | "bcc"> & {
    getRecipientData?(userId: UserId): EmailSendOptions<Templates[Type]>["data"] | undefined
  }
}[keyof Templates]

export interface NotificationContent {
  title: string
  shortDescription: string
  content?: string
  source: NotificationSource
  link?: NotificationGlobalLink
}

export interface NotificationDefinition<Data> {
  type: NotificationType
  getSchema(): z.ZodType<Data>
  getNotification(data: Data, webOrigin: string): NotificationContent
  getEmail?(data: Data, webOrigin: string): NotificationEmail
}

export function createNotificationDefinition<Data>(
  definition: NotificationDefinition<Data>
): NotificationDefinition<Data> {
  return definition
}

export type NotificationSendInput<Data> = {
  definition: NotificationDefinition<Data>
  data: NoInfer<Data>
  actorGroupId?: GroupId
  createdById?: UserId
} & ({ recipientUserIds: UserId[] } | { recipientSelection: NotificationRecipientSelection })
