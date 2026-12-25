import sharp from "sharp"
import { InvalidArgumentError } from "../../error"
import { paletteFromPixelData } from "./cover-palette"
import { CoverAccentRgbSchema } from "./offline"

const ALLOWED_COVER_HOSTS = new Set(["cdn.online.ntnu.no", "cdn.dev.online.ntnu.no"])
const MAX_COVER_BYTES = 25 * 1024 * 1024
const FETCH_TIMEOUT_MS = 10_000
const SAMPLE_WIDTH = 36
const SAMPLE_HEIGHT = 48

export function isAllowedOfflineCoverUrl(imageUrl: string): boolean {
  try {
    const coverUrl = new URL(imageUrl)
    return (
      coverUrl.protocol === "https:" &&
      coverUrl.username === "" &&
      coverUrl.password === "" &&
      (coverUrl.port === "" || coverUrl.port === "443") &&
      ALLOWED_COVER_HOSTS.has(coverUrl.hostname)
    )
  } catch {
    return false
  }
}

export function assertAllowedOfflineCoverUrl(imageUrl: string): void {
  if (!isAllowedOfflineCoverUrl(imageUrl)) {
    throw new InvalidArgumentError("Offline cover image must be an HTTPS URL on the Online CDN.")
  }
}

export async function readCoverAccentRgb(imageUrl: string): Promise<string | null> {
  if (!isAllowedOfflineCoverUrl(imageUrl)) {
    return null
  }

  try {
    const coverUrl = new URL(imageUrl)
    const response = await fetch(coverUrl, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })

    if (!response.ok) {
      return null
    }

    const contentLengthHeader = response.headers.get("content-length")
    if (contentLengthHeader !== null) {
      const contentLength = Number(contentLengthHeader)
      if (!Number.isFinite(contentLength) || contentLength <= 0 || contentLength > MAX_COVER_BYTES) {
        return null
      }
    }

    const imageBuffer = await readResponseBodyWithLimit(response, MAX_COVER_BYTES)
    if (imageBuffer === null) {
      return null
    }

    const { data, info } = await sharp(imageBuffer)
      .rotate()
      .resize(SAMPLE_WIDTH, SAMPLE_HEIGHT, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    if (info.channels !== 4) {
      return null
    }

    const accentRgb = paletteFromPixelData(new Uint8ClampedArray(data))
    const parsedAccent = CoverAccentRgbSchema.safeParse(accentRgb)
    if (!parsedAccent.success) {
      return null
    }

    return parsedAccent.data
  } catch {
    return null
  }
}

async function readResponseBodyWithLimit(response: Response, maxBytes: number): Promise<Buffer | null> {
  if (response.body === null) {
    return null
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let receivedBytes = 0

  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }

    receivedBytes += value.byteLength
    if (receivedBytes > maxBytes) {
      await reader.cancel()
      return null
    }

    chunks.push(value)
  }

  return Buffer.concat(chunks)
}
