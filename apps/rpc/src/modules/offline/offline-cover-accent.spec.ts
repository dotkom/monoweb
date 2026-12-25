import { describe, expect, it } from "vitest"
import { CoverAccentRgbSchema } from "./offline"
import { isAllowedOfflineCoverUrl } from "./offline-cover-accent"

describe("isAllowedOfflineCoverUrl", () => {
  it("allows HTTPS covers on the production CDN", () => {
    expect(isAllowedOfflineCoverUrl("https://cdn.online.ntnu.no/offlines/cover.jpg")).toBe(true)
  })

  it("allows HTTPS covers on the development CDN", () => {
    expect(isAllowedOfflineCoverUrl("https://cdn.dev.online.ntnu.no/offlines/cover.png")).toBe(true)
  })

  it("rejects HTTP URLs", () => {
    expect(isAllowedOfflineCoverUrl("http://cdn.online.ntnu.no/offlines/cover.jpg")).toBe(false)
  })

  it("rejects other hosts", () => {
    expect(isAllowedOfflineCoverUrl("https://example.com/cover.jpg")).toBe(false)
  })

  it("rejects credentials in the URL", () => {
    expect(isAllowedOfflineCoverUrl("https://user:pass@cdn.online.ntnu.no/offlines/cover.jpg")).toBe(false)
  })

  it("rejects unexpected ports", () => {
    expect(isAllowedOfflineCoverUrl("https://cdn.online.ntnu.no:8443/offlines/cover.jpg")).toBe(false)
  })
})

describe("CoverAccentRgbSchema", () => {
  it("accepts three RGB channels", () => {
    expect(CoverAccentRgbSchema.safeParse("11 83 116").success).toBe(true)
  })

  it("rejects values that are not safe to put in CSS", () => {
    expect(CoverAccentRgbSchema.safeParse("11 83 116; background: red").success).toBe(false)
    expect(CoverAccentRgbSchema.safeParse("256 0 0").success).toBe(false)
    expect(CoverAccentRgbSchema.safeParse("rgb(11 83 116)").success).toBe(false)
  })
})
