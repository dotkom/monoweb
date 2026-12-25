import { z } from "zod"

const COVER_ACCENT_CHANNEL = "(?:[0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])"

export const CoverAccentRgbSchema = z
  .string()
  .regex(new RegExp(`^${COVER_ACCENT_CHANNEL} ${COVER_ACCENT_CHANNEL} ${COVER_ACCENT_CHANNEL}$`))

export const OfflineSchema = z.object({
  id: z.string(),
  title: z.string(),
  fileUrl: z.string(),
  imageUrl: z.string(),
  coverAccentRgb: CoverAccentRgbSchema.nullable(),
  publishedAt: z.date(),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export const OfflineWriteSchema = OfflineSchema.omit({
  coverAccentRgb: true,
}).partial({
  id: true,
  updatedAt: true,
  createdAt: true,
})

export type Offline = z.infer<typeof OfflineSchema>
export type OfflineId = Offline["id"]
export type OfflineWrite = z.infer<typeof OfflineWriteSchema>
export type OfflineCreate = OfflineWrite & {
  coverAccentRgb: Offline["coverAccentRgb"]
}
export type OfflineUpdate = Partial<OfflineWrite> & {
  coverAccentRgb?: Offline["coverAccentRgb"]
}

export const OFFLINE_FILE_MAX_SIZE_KIB = 50 * 1024
export const OFFLINE_FILE_WARN_SIZE_KIB = 5 * 1024
export const OFFLINE_IMAGE_MAX_SIZE_KIB = 5 * 1024
