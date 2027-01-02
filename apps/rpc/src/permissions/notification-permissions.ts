import { GroupTypeSchema } from "../modules/group/group"
import {
  BROADCAST_NOTIFICATION_TYPES,
  COMMITTEE_NOTIFICATION_TYPES,
  NotificationTypeSchema,
  type NotificationDraftCreate,
  type NotificationGroup,
  type NotificationManagement,
} from "../modules/notification/notification"
import {
  CommitteeGroupSlug,
  hasAnyCommitteeAffiliation,
  isAdministrator,
  isCommitteeAffiliation,
  isCommitteeMember,
  isGroupMember,
  type AffiliatedPrincipal,
} from "./principal"

type ManagedNotification = Pick<NotificationManagement, "type"> & { actorGroup: NotificationGroup | null }

export function getNotificationVisibility(principal: AffiliatedPrincipal) {
  if (isAdministrator(principal.affiliations)) {
    return null
  }

  return {
    committeeIds: [...principal.affiliations.keys()].filter((affiliation) => isCommitteeAffiliation(affiliation)),
    canViewInterestGroups: isGroupMember(principal.affiliations, CommitteeGroupSlug.BACKLOG),
  }
}

export type NotificationVisibility = ReturnType<typeof getNotificationVisibility>

export function canViewNotification(principal: AffiliatedPrincipal, notification: ManagedNotification): boolean {
  if (isAdministrator(principal.affiliations)) {
    return true
  }

  const isCommitteeMessage = COMMITTEE_NOTIFICATION_TYPES.some((type) => type === notification.type)

  return isCommitteeMessage && canManageNotification(principal, notification.actorGroup)
}

export function canEditNotification(principal: AffiliatedPrincipal, notification: ManagedNotification): boolean {
  const isBroadcast = BROADCAST_NOTIFICATION_TYPES.some((type) => type === notification.type)

  return isBroadcast && canManageNotification(principal, notification.actorGroup)
}

export function canListNotifications(principal: AffiliatedPrincipal): boolean {
  return isCommitteeMember(principal.affiliations)
}

export function canCreateNotifications(principal: AffiliatedPrincipal): boolean {
  return isCommitteeMember(principal.affiliations)
}

export function canCreateNotification(
  principal: AffiliatedPrincipal,
  actorGroup: NotificationGroup,
  type: NotificationDraftCreate["type"] = NotificationTypeSchema.enum.BROADCAST
): boolean {
  if (!canCreateNotifications(principal)) {
    return false
  }

  if (type === NotificationTypeSchema.enum.BROADCAST_IMPORTANT && !canSendImportantNotification(principal)) {
    return false
  }

  return canActAsNotificationGroup(principal, actorGroup)
}

export function canActAsNotificationGroup(principal: AffiliatedPrincipal, group: NotificationGroup): boolean {
  if (isAdministrator(principal.affiliations)) {
    return true
  }

  return hasNotificationGroupAffiliation(principal, [group])
}

export function canManageNotification(principal: AffiliatedPrincipal, actorGroup: NotificationGroup | null): boolean {
  if (isAdministrator(principal.affiliations)) {
    return true
  }

  if (actorGroup === null) {
    return false
  }

  return hasNotificationGroupAffiliation(principal, [actorGroup])
}

export function canSendImportantNotification(principal: AffiliatedPrincipal): boolean {
  return isAdministrator(principal.affiliations)
}

export function canSendNotification(
  principal: AffiliatedPrincipal,
  notification: Pick<NotificationManagement, "actorGroup" | "type">
): boolean {
  if (!canEditNotification(principal, notification)) {
    return false
  }

  if (notification.type === "BROADCAST_IMPORTANT") {
    return canSendImportantNotification(principal)
  }

  return true
}

export function canTargetAllUsers(principal: AffiliatedPrincipal): boolean {
  return isAdministrator(principal.affiliations)
}

export function canTargetSpecificUsers(principal: AffiliatedPrincipal): boolean {
  return isAdministrator(principal.affiliations)
}

export function canTargetGroupMembers(principal: AffiliatedPrincipal, group: NotificationGroup): boolean {
  return canActAsNotificationGroup(principal, group)
}

export function canTargetEventAttendees(
  principal: AffiliatedPrincipal,
  hostingGroups: readonly NotificationGroup[]
): boolean {
  if (isAdministrator(principal.affiliations)) {
    return true
  }

  return hasNotificationGroupAffiliation(principal, hostingGroups)
}

function hasNotificationGroupAffiliation(
  principal: AffiliatedPrincipal,
  groups: readonly NotificationGroup[]
): boolean {
  if (groups.some((group) => group.type === GroupTypeSchema.enum.INTEREST_GROUP)) {
    return isGroupMember(principal.affiliations, CommitteeGroupSlug.BACKLOG)
  }

  return hasAnyCommitteeAffiliation(
    principal.affiliations,
    groups.map((group) => group.slug)
  )
}
