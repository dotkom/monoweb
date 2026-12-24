import { CommitteeGroupSlug, isAdministrator, isCommitteeMember, type AffiliatedPrincipal } from "./principal"

export function canCreateCommitteeApplicationPeriod(principal: AffiliatedPrincipal): boolean {
  return principal.affiliations.has(CommitteeGroupSlug.HOVEDSTYRET)
}

export function canViewCommitteeApplicationPeriods(principal: AffiliatedPrincipal): boolean {
  return isCommitteeMember(principal.affiliations)
}

export function canSetCommitteeApplicationInterviewBlocks(principal: AffiliatedPrincipal): boolean {
  return isAdministrator(principal.affiliations)
}

export function canManageCommitteeApplicationPeriod(userId: string, organizerIds: readonly string[]): boolean {
  return organizerIds.includes(userId)
}

export function canViewDotdageneApplicationStatus(groupId: string): boolean {
  return groupId === CommitteeGroupSlug.BEDKOM || groupId === CommitteeGroupSlug.FAGKOM
}
