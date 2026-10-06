import {
  COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS,
  type CommitteeApplication,
  type CommitteeApplicationOpenPeriod,
} from "@dotkomonline/rpc/committee-application"
import { useState } from "react"

export type ApplicationGroup = CommitteeApplicationOpenPeriod["groups"][number]

export const useApplicationGroups = (groups: ApplicationGroup[], application?: CommitteeApplication) => {
  const [selectedGroupIds, setSelectedGroupIds] = useState(
    () => application?.groupSelections.map((selection) => selection.applicationGroupId) ?? []
  )
  const groupsById = new Map(groups.map((group) => [group.id, group]))
  const selectedGroups = selectedGroupIds.map((id) => groupsById.get(id)).filter((group) => group !== undefined)
  const exclusiveGroups = selectedGroups.filter((group) => group.type === "EXCLUSIVE")
  const additiveGroups = selectedGroups.filter((group) => group.type === "ADDITIVE")

  const toggleGroup = (groupId: string, isSelected: boolean) => {
    setSelectedGroupIds((currentIds) => {
      if (!isSelected) {
        return currentIds.filter((id) => id !== groupId)
      }

      const group = groupsById.get(groupId)

      if (group === undefined || currentIds.includes(groupId)) {
        return currentIds
      }

      if (group.type === "EXCLUSIVE") {
        const count = currentIds.filter((id) => groupsById.get(id)?.type === "EXCLUSIVE").length

        if (count >= COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS) {
          return currentIds
        }
      }

      return [...currentIds, groupId]
    })
  }

  const moveGroup = (groupId: string, direction: -1 | 1) => {
    setSelectedGroupIds((currentIds) => {
      const rankedIds = currentIds.filter((id) => groupsById.get(id)?.type === "EXCLUSIVE")
      const rank = rankedIds.indexOf(groupId)
      const targetId = rankedIds[rank + direction]

      if (rank === -1 || targetId === undefined) {
        return currentIds
      }

      const reordered = [...currentIds]
      reordered[currentIds.indexOf(groupId)] = targetId
      reordered[currentIds.indexOf(targetId)] = groupId

      return reordered
    })
  }

  return {
    selectedGroups,
    selectedGroupIds,
    exclusiveGroups,
    additiveGroups,
    toggleGroup,
    moveGroup,
  }
}
