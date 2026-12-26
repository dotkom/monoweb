import type { AffiliatedPrincipal } from "@dotkomonline/rpc/permissions"
import { canManageSidequestRequestsForGroup } from "@dotkomonline/rpc/sidequest-permissions"

export function canAccessInterestGroupAdmin({
  interestGroupId,
  principal,
}: {
  interestGroupId: string
  principal: AffiliatedPrincipal | undefined
}): boolean {
  if (principal === undefined) {
    return false
  }

  return canManageSidequestRequestsForGroup(principal, interestGroupId)
}
