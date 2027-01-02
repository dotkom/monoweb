import { formatEmailSubject } from "@dotkomonline/utils"
import { z } from "zod"
import { emails } from "../../email/email-template"
import { EventSchema } from "../../event/event"
import { createNotificationDefinition } from "../notification-definition"
import { getEventEmailData } from "./attendance"

export const FEEDBACK_NOTIFICATION = createNotificationDefinition({
  type: "NEW_FEEDBACK_FORM",
  getSchema: () =>
    z.object({
      event: EventSchema.pick({
        id: true,
        title: true,
        imageUrl: true,
        start: true,
      }),
      organizerEmail: z.string(),
      answerDeadline: z.date(),
    }),
  getNotification({ event }, webOrigin) {
    return {
      source: { type: "GLOBAL" },
      title: `Tilbakemelding på ${event.title}`,
      shortDescription: "Hva syntes du om arrangementet? Gi oss en tilbakemelding.",
      link: {
        type: "URL",
        url: `${webOrigin}/tilbakemelding/${event.id}`,
      },
    }
  },
  getEmail({ event, organizerEmail, answerDeadline }, webOrigin) {
    return {
      fromEmailAddress: organizerEmail,
      subject: formatEmailSubject(`Tilbakemelding på ${event.title}`),
      definition: emails.FEEDBACK_FORM_LINK,
      data: {
        ...getEventEmailData(event, webOrigin),
        feedbackLink: `${webOrigin}/tilbakemelding/${event.id}`,
        eventStart: event.start.toISOString(),
        feedbackDeadline: answerDeadline.toISOString(),
        organizerEmail,
      },
    }
  },
})
