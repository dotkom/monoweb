import { z } from "zod"

export const CONTACT_TITLE_MAX_LENGTH = 200
export const CONTACT_BODY_MAX_LENGTH = 10000

export const ContactMessageSchema = z.object({
  title: z.string().max(CONTACT_TITLE_MAX_LENGTH).trim().min(1, "Meldingen trenger et emne"),
  body: z.string().max(CONTACT_BODY_MAX_LENGTH).trim().min(1, "Meldingen trenger innhold"),
})

export type ContactMessage = z.infer<typeof ContactMessageSchema>
