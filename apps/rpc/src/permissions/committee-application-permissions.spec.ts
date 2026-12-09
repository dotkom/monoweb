import { describe, expect, it } from "vitest"
import type { GroupId, GroupRoleType } from "../modules/group/group"
import * as permissions from "./committee-application-permissions"
import type { AffiliatedPrincipal } from "./principal"

function principalWithGroups(groupIds: readonly GroupId[]): AffiliatedPrincipal {
  const affiliations = new Map<GroupId, Set<GroupRoleType>>()

  for (const groupId of groupIds) {
    affiliations.set(groupId, new Set())
  }

  return { affiliations }
}

const configurationPermissions = [
  { group: "hs", canCreate: true, canRead: true, canSetHours: true },
  { group: "dotkom", canCreate: false, canRead: true, canSetHours: true },
  { group: "bedkom", canCreate: false, canRead: true, canSetHours: false },
  { group: "interest-group", canCreate: false, canRead: false, canSetHours: false },
]

describe.each(configurationPermissions)("committee configuration for $group", ({
  group,
  canCreate,
  canRead,
  canSetHours,
}) => {
  it("uses the committee's configuration permissions", () => {
    const principal = principalWithGroups([group])

    expect(permissions.canCreateCommitteeApplicationPeriod(principal)).toBe(canCreate)
    expect(permissions.canViewCommitteeApplicationPeriods(principal)).toBe(canRead)
    expect(permissions.canSetCommitteeApplicationInterviewBlocks(principal)).toBe(canSetHours)
  })
})
