import {
  COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS,
  CommitteeApplicationGroupTypeSchema,
  type CommitteeApplicationOpenPeriod,
} from "@dotkomonline/rpc/committee-application"

export type ApplicationGroup = CommitteeApplicationOpenPeriod["groups"][number]

const GroupType = CommitteeApplicationGroupTypeSchema.enum

export function getApplicationGroupsById(groups: ApplicationGroup[]) {
  return new Map(groups.map((group) => [group.id, group]))
}

export function toggleSelectedGroupId(
  currentIds: string[],
  groupsById: Map<string, ApplicationGroup>,
  groupId: string,
  isSelected: boolean
) {
  if (!isSelected) {
    return currentIds.filter((id) => id !== groupId)
  }

  const group = groupsById.get(groupId)

  if (group === undefined || currentIds.includes(groupId)) {
    return currentIds
  }

  if (group.type === GroupType.EXCLUSIVE) {
    const exclusiveCount = currentIds.filter((id) => groupsById.get(id)?.type === GroupType.EXCLUSIVE).length

    if (exclusiveCount >= COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS) {
      return currentIds
    }
  }

  return [...currentIds, groupId]
}

export function moveSelectedExclusiveGroupId(
  currentIds: string[],
  groupsById: Map<string, ApplicationGroup>,
  groupId: string,
  direction: -1 | 1
) {
  const rankedIds = currentIds.filter((id) => groupsById.get(id)?.type === GroupType.EXCLUSIVE)
  const rank = rankedIds.indexOf(groupId)
  const targetId = rankedIds[rank + direction]

  if (rank === -1 || targetId === undefined) {
    return currentIds
  }

  const reordered = [...currentIds]
  reordered[currentIds.indexOf(groupId)] = targetId
  reordered[currentIds.indexOf(targetId)] = groupId

  return reordered
}

export function replaceSelectedGroupIdsOfType(
  currentIds: string[],
  groupsById: Map<string, ApplicationGroup>,
  groupType: ApplicationGroup["type"],
  nextIdsOfType: string[]
) {
  const exclusiveIds =
    groupType === GroupType.EXCLUSIVE
      ? nextIdsOfType
      : currentIds.filter((id) => groupsById.get(id)?.type === GroupType.EXCLUSIVE)
  const additiveIds =
    groupType === GroupType.ADDITIVE
      ? nextIdsOfType
      : currentIds.filter((id) => groupsById.get(id)?.type === GroupType.ADDITIVE)

  return [...exclusiveIds, ...additiveIds]
}

export function haveSameIds(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((id, index) => id === right[index])
}
