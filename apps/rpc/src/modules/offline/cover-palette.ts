import { converter } from "culori"

export const FALLBACK_COVER_ACCENT_RGB = "11 83 116"

const toHsl = converter("hsl")
const toRgb = converter("rgb")

interface RgbColor {
  r: number
  g: number
  b: number
}

export function paletteFromPixelData(data: Uint8ClampedArray): string {
  const hueBuckets = Array.from({ length: 24 }, () => ({
    weight: 0,
    r: 0,
    g: 0,
    b: 0,
  }))

  let fallbackR = 0
  let fallbackG = 0
  let fallbackB = 0
  let fallbackCount = 0

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 0
    if (alpha < 200) {
      continue
    }

    const r = data[index] ?? 0
    const g = data[index + 1] ?? 0
    const b = data[index + 2] ?? 0
    fallbackR += r
    fallbackG += g
    fallbackB += b
    fallbackCount += 1

    const hsl = toHsl(toCuloriRgb({ r, g, b }))
    const hue = (hsl?.h ?? 0) / 360
    const saturation = hsl?.s ?? 0
    const lightness = hsl?.l ?? 0
    if (lightness < 0.12 || lightness > 0.9 || saturation < 0.14) {
      continue
    }

    const bucketIndex = Math.min(23, Math.floor(hue * 24))
    const bucket = hueBuckets[bucketIndex]
    if (bucket === undefined) {
      continue
    }

    const weight = saturation * (1 - Math.abs(lightness - 0.48))
    bucket.weight += weight
    bucket.r += r * weight
    bucket.g += g * weight
    bucket.b += b * weight
  }

  const winningBucket = hueBuckets.reduce((best, bucket) => (bucket.weight > best.weight ? bucket : best))
  let accent: RgbColor

  if (winningBucket.weight > 0) {
    accent = {
      r: winningBucket.r / winningBucket.weight,
      g: winningBucket.g / winningBucket.weight,
      b: winningBucket.b / winningBucket.weight,
    }
  } else if (fallbackCount > 0) {
    accent = {
      r: fallbackR / fallbackCount,
      g: fallbackG / fallbackCount,
      b: fallbackB / fallbackCount,
    }
  } else {
    return FALLBACK_COVER_ACCENT_RGB
  }

  return accentRgbFromColor(saturateRgb(accent, 1.18))
}

function accentRgbFromColor(color: RgbColor): string {
  const r = Math.round(clamp(color.r, 0, 255))
  const g = Math.round(clamp(color.g, 0, 255))
  const b = Math.round(clamp(color.b, 0, 255))
  return `${r} ${g} ${b}`
}

function saturateRgb(color: RgbColor, amount: number): RgbColor {
  const hsl = toHsl(toCuloriRgb(color))
  const saturated = toRgb({
    mode: "hsl",
    h: hsl?.h ?? 0,
    s: clamp((hsl?.s ?? 0) * amount, 0, 1),
    l: hsl?.l ?? 0,
  })

  return {
    r: (saturated?.r ?? 0) * 255,
    g: (saturated?.g ?? 0) * 255,
    b: (saturated?.b ?? 0) * 255,
  }
}

function toCuloriRgb(color: RgbColor) {
  return {
    mode: "rgb" as const,
    r: color.r / 255,
    g: color.g / 255,
    b: color.b / 255,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
