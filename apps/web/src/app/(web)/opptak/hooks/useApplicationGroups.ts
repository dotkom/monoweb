import { CommitteeApplicationGroupTypeSchema, type CommitteeApplication } from "@dotkomonline/rpc/committee-application"
import { useState } from "react"
import {
  type ApplicationGroup,
  getApplicationGroupsById,
  moveSelectedExclusiveGroupId,
  toggleSelectedGroupId,
} from "../application-group-selection"

const GroupType = CommitteeApplicationGroupTypeSchema.enum

export type { ApplicationGroup }

export const useApplicationGroups = (groups: ApplicationGroup[], application?: CommitteeApplication) => {
  const [selectedGroupIds, setSelectedGroupIds] = useState(
    () => application?.groupSelections.map((selection) => selection.applicationGroupId) ?? []
  )
  const groupsById = getApplicationGroupsById(groups)
  const selectedGroups = selectedGroupIds
    .map((id) => groupsById.get(id))
    .filter((group): group is ApplicationGroup => group !== undefined)
  const exclusiveGroups = selectedGroups.filter((group) => group.type === GroupType.EXCLUSIVE)
  const additiveGroups = selectedGroups.filter((group) => group.type === GroupType.ADDITIVE)

  const toggleGroup = (groupId: string, isSelected: boolean) => {
    setSelectedGroupIds((currentIds) => toggleSelectedGroupId(currentIds, groupsById, groupId, isSelected))
  }

  const moveGroup = (groupId: string, direction: -1 | 1) => {
    setSelectedGroupIds((currentIds) => moveSelectedExclusiveGroupId(currentIds, groupsById, groupId, direction))
  }

  return {
    selectedGroups,
    selectedGroupIds,
    exclusiveGroups,
    additiveGroups,
    toggleGroup,
    moveGroup,
    setSelectedGroupIds,
  }
}
