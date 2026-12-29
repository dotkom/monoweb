import { describe, expect, it } from "vitest"
import { GroupRoleTypeEnum, type GroupId, type GroupRoleType } from "../modules/group/group"
import * as permissions from "./committee-application-permissions"
import type { AffiliatedPrincipalWithSubject } from "./principal"

function principalWithGroups(
  groupIds: readonly GroupId[],
  subject = "user",
  roles: readonly GroupRoleType[] = []
): AffiliatedPrincipalWithSubject {
  const affiliations = new Map<GroupId, Set<GroupRoleType>>()

  for (const groupId of groupIds) {
    affiliations.set(groupId, new Set(roles))
  }

  return { affiliations, subject }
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
    expect(permissions.canSetCommitteeApplicationInterviewBlocks(principal, [])).toBe(canSetHours)
  })
})

describe("committee application interview block representatives", () => {
  it("lets an appointed representative set interview blocks for their committee", () => {
    const representative = principalWithGroups(["bedkom"], "representative")

    expect(permissions.canSetCommitteeApplicationInterviewBlocks(representative, ["representative"])).toBe(true)
    expect(permissions.canSetCommitteeApplicationInterviewBlocks(representative, ["other-member"])).toBe(false)
  })

  it("lets a period organizer set interview blocks for any committee in the period", () => {
    const organizer = principalWithGroups(["bedkom"], "organizer")

    expect(permissions.canSetCommitteeApplicationInterviewBlocks(organizer, [], ["organizer"])).toBe(true)
    expect(permissions.canSetCommitteeApplicationInterviewBlocks(organizer, [], ["other-organizer"])).toBe(false)
  })

  it("lets the current committee leader or deputy set interview blocks without being stored as a representative", () => {
    const leader = principalWithGroups(["bedkom"], "leader", [GroupRoleTypeEnum.LEADER])
    const deputy = principalWithGroups(["bedkom"], "deputy", [GroupRoleTypeEnum.DEPUTY_LEADER])
    const member = principalWithGroups(["bedkom"], "member")

    expect(permissions.canSetCommitteeApplicationInterviewBlocks(leader, [], [], "bedkom")).toBe(true)
    expect(permissions.canSetCommitteeApplicationInterviewBlocks(deputy, [], [], "bedkom")).toBe(true)
    expect(permissions.canSetCommitteeApplicationInterviewBlocks(leader, [], [], "arrkom")).toBe(false)
    expect(permissions.canSetCommitteeApplicationInterviewBlocks(member, [], [], "bedkom")).toBe(false)
  })
})
