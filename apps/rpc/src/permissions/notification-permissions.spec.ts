import { describe, expect, it } from "vitest"
import { canEditNotification, canViewNotification, getNotificationVisibility } from "./notification-permissions"
import type { AffiliatedPrincipal } from "./principal"

const organizer: AffiliatedPrincipal = { affiliations: new Map([["arrkom", new Set()]]) }
const administrator: AffiliatedPrincipal = { affiliations: new Map([["dotkom", new Set()]]) }
const actorGroup = { slug: "arrkom", type: "COMMITTEE" } as const

describe("notification management", () => {
  it("keeps personal notices private even when sent on behalf of a committee", () => {
    const notification = { actorGroup, type: "NEW_MARK" } as const

    expect(canViewNotification(organizer, notification)).toBe(false)
    expect(canViewNotification(administrator, notification)).toBe(true)
    expect(canEditNotification(administrator, notification)).toBe(false)
  })

  it("lets organizers inspect their own updates and edit their broadcasts", () => {
    const update = { actorGroup, type: "EVENT_UPDATE" } as const

    expect(canViewNotification(organizer, update)).toBe(true)
    expect(canEditNotification(organizer, update)).toBe(false)
    expect(canEditNotification(organizer, { actorGroup, type: "BROADCAST" })).toBe(true)
    expect(canViewNotification(organizer, { ...update, actorGroup: { ...actorGroup, slug: "bedkom" } })).toBe(false)
    expect(getNotificationVisibility(organizer)).toEqual({ committeeIds: ["arrkom"], canViewInterestGroups: false })
    expect(getNotificationVisibility(administrator)).toBeNull()
  })
})
