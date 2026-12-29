import { GroupRoleTypeEnum } from "../modules/group/group"
import {
  CommitteeGroupSlug,
  hasGroupRole,
  isAdministrator,
  isCommitteeMember,
  type AffiliatedPrincipal,
  type AffiliatedPrincipalWithSubject,
} from "./principal"

export function canCreateCommitteeApplicationPeriod(principal: AffiliatedPrincipal): boolean {
  return principal.affiliations.has(CommitteeGroupSlug.HOVEDSTYRET)
}

export function canViewCommitteeApplicationPeriods(principal: AffiliatedPrincipal): boolean {
  return isCommitteeMember(principal.affiliations)
}

export function canManageCommitteeApplicationPeriod(userId: string, organizerIds: readonly string[]): boolean {
  return organizerIds.includes(userId)
}

export function canSetCommitteeApplicationInterviewBlocks(
  principal: AffiliatedPrincipalWithSubject,
  representativeIds: readonly string[],
  organizerIds: readonly string[] = [],
  groupId = ""
): boolean {
  if (isAdministrator(principal.affiliations)) {
    return true
  }

  if (canManageCommitteeApplicationPeriod(principal.subject, organizerIds)) {
    return true
  }

  if (representativeIds.includes(principal.subject)) {
    return true
  }

  if (hasGroupRole(principal.affiliations, groupId, GroupRoleTypeEnum.LEADER)) {
    return true
  }

  if (hasGroupRole(principal.affiliations, groupId, GroupRoleTypeEnum.DEPUTY_LEADER)) {
    return true
  }

  return false
}

// TODO: what? why? huh? how does this work? does it? i hope not. how is this related to permissions?
export function canViewDotdageneApplicationStatus(groupId: string): boolean {
  return groupId === CommitteeGroupSlug.BEDKOM || groupId === CommitteeGroupSlug.FAGKOM
}
