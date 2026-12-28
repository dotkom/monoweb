import { Vibrant } from "node-vibrant/node"
import sharp from "sharp"
import { type ImagePalette, ImagePaletteSchema } from "./image-palette"

const THUMBNAIL_SIZE_PX = 160

export async function extractImagePalette(image: Buffer): Promise<ImagePalette | null> {
  const palette = await readPalette(image).catch(() => null)

  if (palette === null) {
    return null
  }

  const swatches = {
    vibrant: palette.Vibrant?.hex ?? null,
    darkVibrant: palette.DarkVibrant?.hex ?? null,
    lightVibrant: palette.LightVibrant?.hex ?? null,
    muted: palette.Muted?.hex ?? null,
    darkMuted: palette.DarkMuted?.hex ?? null,
    lightMuted: palette.LightMuted?.hex ?? null,
  }
  const hasAnyColor = Object.values(swatches).some((color) => color !== null)

  if (!hasAnyColor) {
    return null
  }

  return ImagePaletteSchema.parse(swatches)
}

async function readPalette(image: Buffer) {
  const thumbnail = await sharp(image)
    .resize(THUMBNAIL_SIZE_PX, THUMBNAIL_SIZE_PX, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer()

  // Sharp already resized the image, so Vibrant can sample every pixel.
  return Vibrant.from(thumbnail).quality(1).getPalette()
}
