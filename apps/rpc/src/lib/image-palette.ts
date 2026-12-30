import { getLogger } from "@dotkomonline/logger"
import { createCloudFrontUrl, type ImagePalette } from "@dotkomonline/utils"
import { extractImagePalette } from "@dotkomonline/utils/image-palette"
import { secondsToMilliseconds } from "date-fns"

const IMAGE_DOWNLOAD_TIMEOUT_MS = secondsToMilliseconds(2)
const logger = getLogger("ImagePalette")

export function createImagePaletteReader(cloudFrontUrl: string, uploadPrefix: `${string}/`) {
  const directory = createCloudFrontUrl(cloudFrontUrl, uploadPrefix)

  return async function readImagePalette(imageUrl: string | null): Promise<ImagePalette | null> {
    if (imageUrl === null) {
      return null
    }

    const url = URL.parse(imageUrl)

    if (url === null || !url.href.startsWith(directory)) {
      return null
    }

    try {
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(IMAGE_DOWNLOAD_TIMEOUT_MS),
      })

      if (!response.ok) {
        logger.warn("Image download failed with status %s", response.status)

        return null
      }

      const image = Buffer.from(await response.arrayBuffer())

      return await extractImagePalette(image)
    } catch (error) {
      logger.warn("Could not extract the image palette: %o", error)

      return null
    }
  }
}
