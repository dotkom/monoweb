import {
  createAbsoluteEventPageUrl,
  createCalendarEvent,
  createIcsBody,
  formatEmailSubject,
  slugify,
} from "@dotkomonline/utils"
import { z } from "zod"
import { DEFAULT_EMAIL_FROM_EMAIL_ADDRESS, emails, getReplyToAddresses } from "../../email/email-template"
import { type Event, EventSchema } from "../../event/event"
import { createNotificationDefinition } from "../notification-definition"

export function getEventEmailData(event: Pick<Event, "id" | "title" | "imageUrl">, webOrigin: string) {
  return {
    eventName: event.title,
    eventLink: createAbsoluteEventPageUrl(webOrigin, event.id, event.title),
    eventImageUrl: event.imageUrl,
  }
}

function registration(type: "ATTENDANCE_REGISTRATION" | "ATTENDANCE_REGISTRATION_FROM_QUEUE") {
  return createNotificationDefinition({
    type,
    getSchema: () =>
      z.object({
        event: EventSchema,
        organizerEmails: z.array(z.string()),
        deregistrationDeadline: z.date(),
      }),
    getNotification({ event }) {
      const isPromotion = type === "ATTENDANCE_REGISTRATION_FROM_QUEUE"

      return {
        source: { type: "EVENT", eventId: event.id },
        title: `Du er påmeldt ${event.title}`,
        shortDescription: isPromotion ? "Du har fått plass fra køen." : "Påmeldingen din er bekreftet.",
      }
    },
    getEmail({ event, organizerEmails, deregistrationDeadline }, webOrigin) {
      const calendarEvent = createCalendarEvent(event, webOrigin)

      return {
        replyTo: getReplyToAddresses(organizerEmails),
        subject: formatEmailSubject(`Du er påmeldt ${event.title}`),
        definition: emails.EVENT_ATTENDANCE,
        data: {
          ...getEventEmailData(event, webOrigin),
          deregistrationDeadline: deregistrationDeadline.toISOString(),
        },
        attachments: [
          {
            filename: `${slugify(event.title)}.ics`,
            contentType: "text/calendar; charset=utf-8",
            rawContent: Buffer.from(createIcsBody(calendarEvent)).toString("base64"),
          },
        ],
      }
    },
  })
}

function deregistration(type: "ATTENDANCE_DEREGISTRATION" | "ATTENDANCE_COMPLETION_FAILED") {
  return createNotificationDefinition({
    type,
    getSchema: () =>
      z.object({
        event: EventSchema,
        organizerEmails: z.array(z.string()),
        title: z.string(),
        details: z.string().nullable(),
      }),
    getNotification({ event, title, details }) {
      return {
        source: { type: "EVENT", eventId: event.id },
        title: `Du har blitt avmeldt ${event.title}`,
        shortDescription: title,
        content: details ?? title,
      }
    },
    getEmail({ event, organizerEmails, title, details }, webOrigin) {
      return {
        replyTo: getReplyToAddresses(organizerEmails),
        subject: formatEmailSubject(`Du har blitt avmeldt ${event.title}`),
        definition: emails.EVENT_AUTOMATIC_DEREGISTRATION,
        data: {
          ...getEventEmailData(event, webOrigin),
          title,
          details,
          organizerEmail: organizerEmails[0] ?? DEFAULT_EMAIL_FROM_EMAIL_ADDRESS,
        },
      }
    },
  })
}

export const ATTENDANCE_NOTIFICATIONS = {
  ATTENDANCE_REGISTRATION: registration("ATTENDANCE_REGISTRATION"),
  ATTENDANCE_REGISTRATION_FROM_QUEUE: registration("ATTENDANCE_REGISTRATION_FROM_QUEUE"),
  ATTENDANCE_DEREGISTRATION: deregistration("ATTENDANCE_DEREGISTRATION"),
  ATTENDANCE_COMPLETION_FAILED: deregistration("ATTENDANCE_COMPLETION_FAILED"),
  ATTENDANCE_QUEUE_UPDATE: createNotificationDefinition({
    type: "ATTENDANCE_QUEUE_UPDATE",
    getSchema: () =>
      z.object({
        event: EventSchema,
        position: z.int().positive(),
      }),
    getNotification({ event, position }) {
      return {
        source: { type: "EVENT", eventId: event.id },
        title: `Du har rykket frem i køen til ${event.title}`,
        shortDescription: `Du er nå på ${position}. plass i køen.`,
      }
    },
    getEmail({ event, position }, webOrigin) {
      return {
        replyTo: [DEFAULT_EMAIL_FROM_EMAIL_ADDRESS],
        subject: formatEmailSubject(`Du har rykket frem i køen til ${event.title}`),
        definition: emails.QUEUE_NOTIFICATION,
        data: {
          ...getEventEmailData(event, webOrigin),
          position,
        },
      }
    },
  }),
}
