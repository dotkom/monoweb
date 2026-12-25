import { CoverAccentRgbSchema, type Offline } from "@dotkomonline/rpc/offline"
import type { CSSProperties } from "react"

/** RGB equivalent of `--color-brand` (`#0b5374`), used when mixing year accents. */
const BRAND_COVER_ACCENT_RGB = "11 83 116"

export function getStoredCoverAccentRgb(offline: Pick<Offline, "coverAccentRgb">): string | null {
  const parsedAccent = CoverAccentRgbSchema.safeParse(offline.coverAccentRgb)
  if (parsedAccent.success) {
    return parsedAccent.data
  }

  return null
}

export function mixAccents(accents: Array<string | null>): string {
  if (accents.length === 0) {
    return BRAND_COVER_ACCENT_RGB
  }

  let totalR = 0
  let totalG = 0
  let totalB = 0

  for (const accent of accents) {
    const [r, g, b] = (accent ?? BRAND_COVER_ACCENT_RGB).split(" ").map(Number)
    totalR += r ?? 0
    totalG += g ?? 0
    totalB += b ?? 0
  }

  const count = accents.length

  return `${Math.round(totalR / count)} ${Math.round(totalG / count)} ${Math.round(totalB / count)}`
}

export function coverAccentWashStyle(accentRgb: string | null): CSSProperties {
  const accentColor = accentRgb === null ? "var(--color-brand)" : `rgb(${accentRgb})`

  return {
    "--offline-accent": accentColor,
    "--offline-wash": "color-mix(in srgb, var(--offline-accent) 38%, transparent)",
    "--offline-wash-light": "color-mix(in srgb, var(--offline-accent) 62%, transparent)",
  } as CSSProperties
}
