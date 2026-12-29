import { cp, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { type InferEmailData, emails, renderEmailTemplate } from "../modules/email/email-template"

const outputDirectory = fileURLToPath(new URL("../../dist/email-previews/", import.meta.url))

const eventData = {
  eventName: "Bedriftspresentasjon med Online AS",
  eventLink: "https://online.ntnu.no/arrangementer/online-as",
  eventImageUrl: "https://e0.365dm.com/23/06/1600x900/skysports-arsenal-fixtures_6186945.jpg",
}

const companyContactData = {
  companyName: "Online AS",
  contactName: "John Cena",
  contactEmail: "cena@online.ntnu.no",
  contactTel: "+47 123 45 678",
}

const companyCollaborationData = {
  ...companyContactData,
  requestsCompanyPresentation: true,
  requestsCourseEvent: false,
  requestsTwoInOneDeal: true,
  requestsInstagramTakeover: false,
  requestsExcursionParticipation: true,
  requestsCollaborationEvent: false,
  requestsFemalesInTechEvent: true,
  comment:
    "<p>Vi ønsker å møte informatikkstudentene og fortelle om sommerjobber.</p><p>Vi har mange spennende muligheter for studenter.</p>",
}

const committeeEmailData = {
  firstName: "Brage",
  email: "brage@online.ntnu.no",
  password: "abcd1234",
  dotkomLeaderName: "John Cena",
  committeeLeaderName: "Steve Austin",
}

// Every template must have sample data matching its definition.
const sampleData = {
  NOTIFICATION: {
    title: "Viktig informasjon fra Online",
    message: "<p>Hei! Her er <strong>ny informasjon</strong> til deg.</p>",
    senderName: "Fagkom",
    notificationUrl: "https://online.ntnu.no/varslinger/preview",
    linkUrl: "https://online.ntnu.no/nyheter/eksempel",
  },
  COMPANY_COLLABORATION_RECEIPT: companyCollaborationData,
  COMPANY_COLLABORATION_NOTIFICATION: companyCollaborationData,
  COMPANY_INVOICE_NOTIFICATION: {
    ...companyContactData,
    organizationNumber: "123456789",
    invoiceRelation: "Bedriftspresentasjon i november",
    preferredDeliveryMethod: "E-post",
    preferredPurchaseOrderNumber: 123,
    preferredDueDateLength: 30,
    comment: "Merk fakturaen med bestillingsnummeret.",
  },
  FEEDBACK_FORM_LINK: {
    ...eventData,
    feedbackLink: "https://online.ntnu.no/tilbakemelding/eksempel",
    eventStart: "2026-11-12T16:00:00Z",
    feedbackDeadline: "2026-11-19T22:59:00Z",
    organizerEmail: "bedkom@online.ntnu.no",
  },
  EVENT_ATTENDANCE: {
    ...eventData,
    deregistrationDeadline: "2026-11-10T12:00:00Z",
  },
  EVENT_AUTOMATIC_DEREGISTRATION: {
    ...eventData,
    title: "Påmeldingen ble ikke fullført",
    details: "Betalingen ble ikke gjennomført innen fristen.",
    organizerEmail: "bedkom@online.ntnu.no",
  },
  EVENT_MESSAGE: {
    ...eventData,
    message: "<p>Velkommen til bedriftspresentasjonen!</p><p>Vi møtes ved hovedinngangen klokken 17.00.</p>",
    queuePosition: null,
  },
  EVENT_MISSED_ATTENDANCE_MARKS: {
    eventName: eventData.eventName,
    eventLink: eventData.eventLink,
    markLink: "https://online.ntnu.no/admin/prikker/id",
    affectedAttendeeCount: 2,
  },
  RECEIVED_MARK: {
    title: "Manglende tilbakemelding",
    details: "Tilbakemeldingsskjemaet ble ikke besvart innen fristen.",
    markCountLabel: "2 prikker",
    totalMarkCountLabel: "3 prikker",
    responsibleGroups: [
      {
        name: "Bedriftskomiteen",
        email: "bedkom@online.ntnu.no",
      },
    ],
    isSuspension: false,
    isSuspended: false,
    endsAt: "2026-11-26T16:00:00Z",
  },
  QUEUE_NOTIFICATION: {
    ...eventData,
    position: 2,
  },
  COMMITTEE_EMAIL_CREATED: committeeEmailData,
  COMMITTEE_EMAIL_CREATED_2FA_ENFORCED: {
    ...committeeEmailData,
    recoveryCode: "1234-5678",
  },
  COMMITTEE_APPLICATION_INTERVIEWS: {
    groupName: "Dotkom",
    periodName: "Komitéopptak 2026",
    applicantCountLabel: "3 søkere",
    interviewsUrl:
      "https://online.ntnu.no/admin/opptak/0f5e8a4c-2d1b-4c3a-9e7f-6a5b4c3d2e04/intervjuer/11296119-941f-4ea1-a2bc-9ce2f8efcf41",
    interviews: [
      {
        applicantName: "Ola Nordmann",
        phone: "+47 123 45 678",
        email: "ola@example.com",
        startsAt: "2026-10-13T07:00:00.000Z",
        locationName: "R1",
        locationUrl: "https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=1",
      },
      {
        applicantName: "Kari Nordmann",
        phone: null,
        email: "kari@example.com",
        startsAt: "2026-10-13T07:30:00.000Z",
        locationName: "R2",
        locationUrl: null,
      },
    ],
    unmatchedCountLabel: "1 søker",
    hasUnmatchedApplicants: true,
    hasMatchedInterviews: true,
    unmatchedApplicants: [
      {
        applicantName: "Per Hansen",
        phone: "+47 987 65 432",
        email: "per@example.com",
      },
    ],
  },
  BUG_REPORT: {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
    profileUrl: "https://online.ntnu.no/profil/dotkom",
    firstName: "Brage",
    name: "Brage Andreas Hoven",
    title: "Påmeldingsknappen mangler",
    body: "<p>Påmeldingsknappen vises ikke på arrangementssiden.</p><p>Det er ingen påmeldingsknapp på arrangementssiden bro.</p><p>Fiks det greiene der så jeg kan melde meg på</p>",
  },
  CONTACT_MESSAGE: {
    targetName: "ITEX",
    targetUrl: "https://online.ntnu.no/arrangementer/itex/123",
    event: {
      imageUrl: eventData.eventImageUrl,
      start: "2027-02-17T09:00:00Z",
    },
    firstName: "Ola",
    name: "Ola Nordmann",
    profileUrl: "https://online.ntnu.no/profil/ola",
    title: "Spørsmål om arrangementet",
    body: "Hei! Når starter arrangementet?",
  },
} satisfies { [TemplateType in keyof typeof emails]: InferEmailData<(typeof emails)[TemplateType]> }

await mkdir(outputDirectory, { recursive: true })

// We copy the email icons to the dist directory so we can serve them locally without needing to have them in prod
await cp(new URL("../../../web/public/email-icons/", import.meta.url), join(outputDirectory, "email-icons"), {
  recursive: true,
})

async function writePreview(filename: string, html: string): Promise<void> {
  await writeFile(
    join(outputDirectory, filename),
    // We use the local paths to the icons we just copied instead of the regular production URLs
    html.replaceAll("https://online.ntnu.no/email-icons/", "email-icons/"),
    "utf-8"
  )
}

const previews: { filename: string; label: string }[] = []

for (const definition of Object.values(emails)) {
  const data = definition.getSchema().parse(sampleData[definition.type])
  const html = await renderEmailTemplate(definition, data)
  const filename = `${definition.type.toLowerCase()}.html`

  await writePreview(filename, html)

  previews.push({
    filename,
    label: definition.type,
  })
}

// Generate event message with queued position
const queuedMessageData = emails.EVENT_MESSAGE.getSchema().parse({
  ...sampleData.EVENT_MESSAGE,
  queuePosition: 2,
})
const queuedMessageHtml = await renderEmailTemplate(emails.EVENT_MESSAGE, queuedMessageData)

await writePreview("event_message_queued.html", queuedMessageHtml)

previews.push({
  filename: "event_message_queued.html",
  label: "EVENT_MESSAGE (queued)",
})

const groupContactData = emails.CONTACT_MESSAGE.getSchema().parse({
  ...sampleData.CONTACT_MESSAGE,
  targetName: "Fagkom",
  targetUrl: "https://online.ntnu.no/grupper/fagkom",
  event: null,
  title: "Spørsmål om kurs",
  body: "Hei! Har dere planer om å arrangere flere kurs dette semesteret?",
})
const groupContactHtml = await renderEmailTemplate(emails.CONTACT_MESSAGE, groupContactData)

await writePreview("contact_message_group.html", groupContactHtml)

previews.push({
  filename: "contact_message_group.html",
  label: "CONTACT_MESSAGE (group)",
})

const contactWithoutImageData = emails.CONTACT_MESSAGE.getSchema().parse({
  ...sampleData.CONTACT_MESSAGE,
  event: {
    ...sampleData.CONTACT_MESSAGE.event,
    imageUrl: null,
  },
})
const contactWithoutImageHtml = await renderEmailTemplate(emails.CONTACT_MESSAGE, contactWithoutImageData)

await writePreview("contact_message_no_image.html", contactWithoutImageHtml)

previews.push({
  filename: "contact_message_no_image.html",
  label: "CONTACT_MESSAGE (event without image)",
})

// Generate both versions of the suspension email
for (const isIndefiniteSuspension of [false, true]) {
  const suspensionData = {
    ...sampleData.RECEIVED_MARK,
    title: "Suspensjon for manglende betaling",
    details: "Betalingen for arrangementet ble ikke gjennomført innen fristen.",
    markCountLabel: "6 prikker",
    totalMarkCountLabel: "7 prikker",
    isSuspension: true,
    isSuspended: true,
    endsAt: isIndefiniteSuspension ? null : sampleData.RECEIVED_MARK.endsAt,
  } satisfies InferEmailData<typeof emails.RECEIVED_MARK>
  const data = emails.RECEIVED_MARK.getSchema().parse(suspensionData)

  const filename = `received_mark_suspension_${isIndefiniteSuspension ? "indefinite" : "temporary"}.html`
  const html = await renderEmailTemplate(emails.RECEIVED_MARK, data)

  await writePreview(filename, html)

  previews.push({
    filename,
    label: `RECEIVED_MARK (${isIndefiniteSuspension ? "indefinite" : "temporary"} suspension)`,
  })
}

console.log(`Generated ${previews.length} email previews at ${outputDirectory}`)
