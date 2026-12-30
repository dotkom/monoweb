import { z } from "zod"

const HEX_CODE_SCHEMA = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .nullable()

export const ImagePaletteSchema = z.object({
  vibrant: HEX_CODE_SCHEMA,
  darkVibrant: HEX_CODE_SCHEMA,
  lightVibrant: HEX_CODE_SCHEMA,
  muted: HEX_CODE_SCHEMA,
  darkMuted: HEX_CODE_SCHEMA,
  lightMuted: HEX_CODE_SCHEMA,
})

export type ImagePalette = z.infer<typeof ImagePaletteSchema>
