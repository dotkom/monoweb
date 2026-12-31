import { formatEmailSubject } from "@dotkomonline/utils"
import { z } from "zod"
import { emails, getReplyToAddresses } from "../../email/email-template"
import { getGroupDisplayName } from "../../group/group"
import { formatMarkCount, MarkSchema } from "../../mark/mark"
import { createNotificationDefinition } from "../notification-definition"

function getMarkTitle(weight: number, isSuspension: boolean) {
  return isSuspension ? "Du har blitt suspendert" : `Du har fått ${formatMarkCount(weight)}`
}

export const MARK_NOTIFICATION = createNotificationDefinition({
  type: "NEW_MARK",
  getSchema: () =>
    z.object({
      mark: MarkSchema.pick({
        title: true,
        details: true,
        weight: true,
        groups: true,
      }),
      totalMarkWeight: z.number(),
      isSuspension: z.boolean(),
      isSuspended: z.boolean(),
      endsAt: z.date().nullable(),
    }),
  getNotification({ mark, totalMarkWeight, isSuspension, isSuspended }, webOrigin) {
    const status = isSuspended
      ? "Du er suspendert fra å melde deg på Onlines arrangementer."
      : `Du har nå totalt ${formatMarkCount(totalMarkWeight)}.`

    return {
      source: { type: "GLOBAL" },
      title: getMarkTitle(mark.weight, isSuspension),
      shortDescription: mark.title,
      content: [mark.title, mark.details, status].join("\n\n"),
      link: {
        type: "URL",
        url: `${webOrigin}/profil`,
      },
    }
  },
  getEmail({ mark, totalMarkWeight, isSuspension, isSuspended, endsAt }) {
    const organizerEmails = mark.groups.map((group) => group.email).filter((email) => email !== null)

    return {
      replyTo: getReplyToAddresses(organizerEmails),
      subject: formatEmailSubject(getMarkTitle(mark.weight, isSuspension)),
      definition: emails.RECEIVED_MARK,
      data: {
        title: mark.title,
        details: mark.details,
        markCountLabel: formatMarkCount(mark.weight),
        totalMarkCountLabel: formatMarkCount(totalMarkWeight),
        responsibleGroups: mark.groups.map((group) => ({
          name: getGroupDisplayName(group),
          email: group.email,
        })),
        isSuspension,
        isSuspended,
        endsAt: endsAt?.toISOString() ?? null,
      },
    }
  },
})
