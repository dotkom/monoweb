import { z } from "zod"
import { getGroupDisplayName, getInterestGroupAdminUrl } from "../../group/group"
import { SidequestSummarySchema } from "../../sidequest/sidequest"
import { createNotificationDefinition } from "../notification-definition"

const SidequestDetailsSchema = SidequestSummarySchema.pick({
  id: true,
  title: true,
  interestGroup: true,
})

export const SIDEQUEST_NOTIFICATIONS = {
  NEW_SIDEQUEST: createNotificationDefinition({
    type: "NEW_SIDEQUEST",
    getSchema: () => SidequestDetailsSchema,
    getNotification(sidequest) {
      const displayName = getGroupDisplayName(sidequest.interestGroup)

      return {
        title: `Ny Sidequest: ${sidequest.title}`,
        shortDescription: `${displayName} har publisert en ny Sidequest.`,
        source: {
          type: "SIDEQUEST",
          sidequestId: sidequest.id,
        },
      }
    },
  }),

  SIDEQUEST_REQUEST_REVIEWED: createNotificationDefinition({
    type: "SIDEQUEST_REQUEST_REVIEWED",
    getSchema: () =>
      z.object({
        sidequest: SidequestDetailsSchema,
        isApproved: z.boolean(),
        fundingAmountNok: z.number().nullable(),
      }),
    getNotification({ sidequest, isApproved, fundingAmountNok }, webOrigin) {
      const title = isApproved
        ? `Søknaden din er godkjent: ${sidequest.title}`
        : `Søknaden din er avslått: ${sidequest.title}`

      const shortDescription = isApproved
        ? fundingAmountNok !== null
          ? `"${sidequest.title}" er publisert. Husk å sende kvittering innen 2 uker.`
          : `"${sidequest.title}" er publisert og synlig for medlemmer.`
        : `Søknaden om å arrangere "${sidequest.title}" er avslått.`

      const content = fundingAmountNok !== null
        ? [
            `<p>"${sidequest.title}" er publisert og synlig for medlemmer. Dere er innvilget ${fundingAmountNok} kr i støtte.</p>`,
            '<p>Man må selv legge ut, og i etterkant sende inn kvittering på <a href="https://autobank.online.ntnu.no/">Autobank.online.ntnu.no</a> med informasjon om hvor mange som møtte opp. Kvitteringen må sendes innen 2 uker etter arrangementet. I feltet "Ansvarlig enhet" setter du Backlog, og ellers bare beskriv hva utlegget har gått til.</p>',
          ].join("")
        : undefined

      const url = `${webOrigin}${getInterestGroupAdminUrl(sidequest.interestGroup.slug)}/soknader/${sidequest.id}`

      return {
        source: { type: "GLOBAL" },
        title,
        shortDescription,
        content,
        link: {
          type: "URL",
          url,
        },
      }
    },
  }),
}
