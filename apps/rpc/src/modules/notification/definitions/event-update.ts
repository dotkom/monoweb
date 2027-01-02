import { formatEmailSubject, richTextToPlainText } from "@dotkomonline/utils"
import { z } from "zod"
import { DEFAULT_EMAIL_FROM_EMAIL_ADDRESS, emails } from "../../email/email-template"
import { EventSchema } from "../../event/event"
import { getGroupDisplayName, GroupSchema } from "../../group/group"
import { MAXIMUM_NOTIFICATION_SHORT_DESCRIPTION_LENGTH } from "../notification"
import { createNotificationDefinition } from "../notification-definition"
import { getEventEmailData } from "./attendance"

export const EVENT_UPDATE_NOTIFICATION = createNotificationDefinition({
  type: "EVENT_UPDATE",
  getSchema: () =>
    z.object({
      event: EventSchema.pick({ id: true, imageUrl: true, title: true }),
      sender: GroupSchema.nullable(),
      title: z.string(),
      message: z.string(),
      queuePositions: z.map(z.string(), z.number().int().positive()),
    }),
  getNotification({ event, title, message }) {
    const description = richTextToPlainText(message, null).trim()

    return {
      source: { type: "EVENT", eventId: event.id },
      title,
      shortDescription:
        description.length === 0 ? title : description.slice(0, MAXIMUM_NOTIFICATION_SHORT_DESCRIPTION_LENGTH),
      content: message,
    }
  },
  getEmail({ event, sender, title, message, queuePositions }, webOrigin) {
    const sourceEmail = sender?.email ?? DEFAULT_EMAIL_FROM_EMAIL_ADDRESS
    const data = {
      ...getEventEmailData(event, webOrigin),
      message,
      queuePosition: null,
    }

    return {
      fromEmailAddress: sourceEmail,
      replyTo: [sourceEmail],
      fromName: sender === null ? undefined : getGroupDisplayName(sender),
      subject: formatEmailSubject(title),
      definition: emails.EVENT_MESSAGE,
      data,
      getRecipientData(userId) {
        const queuePosition = queuePositions.get(userId)

        if (queuePosition === undefined) {
          return undefined
        }

        return { ...data, queuePosition }
      },
    }
  },
})
