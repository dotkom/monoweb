"use client"

import {
  COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS,
  CommitteeApplicationGroupTypeSchema,
  isInterviewAvailabilityValid,
  type CommitteeApplicationInterviewAvailability,
  type CommitteeApplicationOpenPeriod,
} from "@dotkomonline/rpc/committee-application"
import { useState } from "react"
import {
  getApplicationGroupsById,
  haveSameIds,
  moveSelectedExclusiveGroupId,
  replaceSelectedGroupIdsOfType,
  toggleSelectedGroupId,
} from "../application-group-selection"
import { areInterviewIntervalsEqual, subtractInterviewIntervals } from "../interview-availability"
import { AboutMeField, StudyYearField } from "./ApplicationDetailsFields"
import { ApplicationEditDialog } from "./ApplicationEditDialog"
import type { ApplicationSummarySection } from "./ApplicationSummaryStep"
import { InterviewAvailabilityStep } from "./availability/InterviewAvailabilityStep"
import { CommitteeSelectionStep } from "./groups/CommitteeSelectionStep"
import { GroupRankingStep } from "./groups/GroupRankingStep"
import { SelectedGroupsMenu } from "./groups/SelectedGroupsMenu"
import type { ApplicationGroup } from "../hooks/useApplicationGroups"

const GroupType = CommitteeApplicationGroupTypeSchema.enum

interface ApplicationSectionEditorsProps {
  section: ApplicationSummarySection | null
  applicationPeriod: CommitteeApplicationOpenPeriod
  groups: ApplicationGroup[]
  selectedGroupIds: string[]
  additiveGroups: ApplicationGroup[]
  studyYear: number | null
  aboutMe: string
  interviewWindows: CommitteeApplicationInterviewAvailability[]
  unavailability: CommitteeApplicationInterviewAvailability[]
  onClose: () => void
  onSaveGroupIds: (groupIds: string[]) => void
  onSaveStudyYear: (studyYear: number) => void
  onSaveAboutMe: (aboutMe: string) => void
  onSaveUnavailability: (unavailability: CommitteeApplicationInterviewAvailability[]) => void
}

export const ApplicationSectionEditors = ({
  section,
  applicationPeriod,
  groups,
  selectedGroupIds,
  additiveGroups,
  studyYear,
  aboutMe,
  interviewWindows,
  unavailability,
  onClose,
  onSaveGroupIds,
  onSaveStudyYear,
  onSaveAboutMe,
  onSaveUnavailability,
}: ApplicationSectionEditorsProps) => {
  if (section === null) {
    return null
  }

  if (section === "exclusiveGroups" || section === "additiveGroups") {
    return (
      <GroupSelectionEditor
        groupType={section === "exclusiveGroups" ? GroupType.EXCLUSIVE : GroupType.ADDITIVE}
        groups={groups}
        selectedGroupIds={selectedGroupIds}
        onClose={onClose}
        onSave={onSaveGroupIds}
      />
    )
  }

  if (section === "ranking") {
    return (
      <GroupRankingEditor
        groups={groups}
        selectedGroupIds={selectedGroupIds}
        additiveGroups={additiveGroups}
        onClose={onClose}
        onSave={onSaveGroupIds}
      />
    )
  }

  if (section === "studyYear") {
    return <StudyYearEditor studyYear={studyYear} onClose={onClose} onSave={onSaveStudyYear} />
  }

  if (section === "aboutMe") {
    return <AboutMeEditor aboutMe={aboutMe} onClose={onClose} onSave={onSaveAboutMe} />
  }

  return (
    <AvailabilityEditor
      applicationPeriod={applicationPeriod}
      interviewWindows={interviewWindows}
      unavailability={unavailability}
      onClose={onClose}
      onSave={onSaveUnavailability}
    />
  )
}

interface GroupSelectionEditorProps {
  groupType: ApplicationGroup["type"]
  groups: ApplicationGroup[]
  selectedGroupIds: string[]
  onClose: () => void
  onSave: (groupIds: string[]) => void
}

const GroupSelectionEditor = ({ groupType, groups, selectedGroupIds, onClose, onSave }: GroupSelectionEditorProps) => {
  const groupsById = getApplicationGroupsById(groups)
  const [draftGroupIds, setDraftGroupIds] = useState(selectedGroupIds)
  const selectedGroups = draftGroupIds
    .map((id) => groupsById.get(id))
    .filter((group): group is ApplicationGroup => group !== undefined)
  const exclusiveCount = selectedGroups.filter((group) => group.type === GroupType.EXCLUSIVE).length
  const hasValidGroups = selectedGroups.length > 0 && exclusiveCount <= COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS
  const hasChanged = !haveSameIds(draftGroupIds, selectedGroupIds)
  const title = groupType === GroupType.EXCLUSIVE ? "Enten-eller-grupper" : "Både-og-grupper"

  return (
    <ApplicationEditDialog
      isOpen
      title={title}
      size="2xl"
      canSave={hasChanged && hasValidGroups}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose()
        }
      }}
      onSave={() => {
        onSave(
          replaceSelectedGroupIdsOfType(
            selectedGroupIds,
            groupsById,
            groupType,
            draftIdsOfType(draftGroupIds, groupsById, groupType)
          )
        )
        onClose()
      }}
    >
      <div className="flex flex-col gap-4">
        <div className="flex justify-end">
          <SelectedGroupsMenu
            selectedGroups={selectedGroups.filter((group) => group.type === groupType)}
            onRemoveGroup={(groupId) =>
              setDraftGroupIds((currentIds) => toggleSelectedGroupId(currentIds, groupsById, groupId, false))
            }
          />
        </div>
        <CommitteeSelectionStep
          groups={groups}
          selectedGroupIds={draftGroupIds}
          groupType={groupType}
          onSelectionChange={(groupId, isSelected) =>
            setDraftGroupIds((currentIds) => toggleSelectedGroupId(currentIds, groupsById, groupId, isSelected))
          }
        />
      </div>
    </ApplicationEditDialog>
  )
}

function draftIdsOfType(
  groupIds: string[],
  groupsById: Map<string, ApplicationGroup>,
  groupType: ApplicationGroup["type"]
) {
  return groupIds.filter((id) => groupsById.get(id)?.type === groupType)
}

interface GroupRankingEditorProps {
  groups: ApplicationGroup[]
  selectedGroupIds: string[]
  additiveGroups: ApplicationGroup[]
  onClose: () => void
  onSave: (groupIds: string[]) => void
}

const GroupRankingEditor = ({ groups, selectedGroupIds, additiveGroups, onClose, onSave }: GroupRankingEditorProps) => {
  const groupsById = getApplicationGroupsById(groups)
  const [draftGroupIds, setDraftGroupIds] = useState(selectedGroupIds)
  const draftExclusiveGroups = draftGroupIds
    .map((id) => groupsById.get(id))
    .filter((group): group is ApplicationGroup => group !== undefined && group.type === GroupType.EXCLUSIVE)
  const hasChanged = !haveSameIds(draftGroupIds, selectedGroupIds)

  return (
    <ApplicationEditDialog
      isOpen
      title="Rekkefølge på grupper"
      canSave={hasChanged}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose()
        }
      }}
      onSave={() => {
        onSave(draftGroupIds)
        onClose()
      }}
    >
      <GroupRankingStep
        selectedExclusiveGroups={draftExclusiveGroups}
        selectedAdditiveGroups={additiveGroups}
        onMoveGroup={(groupId, direction) =>
          setDraftGroupIds((currentIds) => moveSelectedExclusiveGroupId(currentIds, groupsById, groupId, direction))
        }
      />
    </ApplicationEditDialog>
  )
}

interface StudyYearEditorProps {
  studyYear: number | null
  onClose: () => void
  onSave: (studyYear: number) => void
}

const StudyYearEditor = ({ studyYear, onClose, onSave }: StudyYearEditorProps) => {
  const [draftStudyYear, setDraftStudyYear] = useState(studyYear)
  const hasChanged = draftStudyYear !== studyYear

  return (
    <ApplicationEditDialog
      isOpen
      title="Årstrinn"
      canSave={hasChanged && draftStudyYear !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose()
        }
      }}
      onSave={() => {
        if (draftStudyYear !== null) {
          onSave(draftStudyYear)
          onClose()
        }
      }}
    >
      <StudyYearField studyYear={draftStudyYear} onStudyYearChange={setDraftStudyYear} />
    </ApplicationEditDialog>
  )
}

interface AboutMeEditorProps {
  aboutMe: string
  onClose: () => void
  onSave: (aboutMe: string) => void
}

const AboutMeEditor = ({ aboutMe, onClose, onSave }: AboutMeEditorProps) => {
  const [draftAboutMe, setDraftAboutMe] = useState(aboutMe)
  const hasChanged = draftAboutMe !== aboutMe
  const hasAboutMe = draftAboutMe.trim().length > 0

  return (
    <ApplicationEditDialog
      isOpen
      title="Om deg"
      size="xl"
      canSave={hasChanged && hasAboutMe}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose()
        }
      }}
      onSave={() => {
        onSave(draftAboutMe)
        onClose()
      }}
    >
      <AboutMeField aboutMe={draftAboutMe} onAboutMeChange={setDraftAboutMe} />
    </ApplicationEditDialog>
  )
}

interface AvailabilityEditorProps {
  applicationPeriod: CommitteeApplicationOpenPeriod
  interviewWindows: CommitteeApplicationInterviewAvailability[]
  unavailability: CommitteeApplicationInterviewAvailability[]
  onClose: () => void
  onSave: (unavailability: CommitteeApplicationInterviewAvailability[]) => void
}

const AvailabilityEditor = ({
  applicationPeriod,
  interviewWindows,
  unavailability,
  onClose,
  onSave,
}: AvailabilityEditorProps) => {
  const [draftUnavailability, setDraftUnavailability] = useState(unavailability)
  const interviewAvailability = subtractInterviewIntervals(interviewWindows, draftUnavailability)
  const hasChanged = !areInterviewIntervalsEqual(draftUnavailability, unavailability)
  const hasAvailability =
    interviewAvailability.length > 0 &&
    interviewAvailability.every((interval) => isInterviewAvailabilityValid(interval, applicationPeriod))

  return (
    <ApplicationEditDialog
      isOpen
      title="Tilgjengelighet for intervju"
      size="2xl"
      canSave={hasChanged && hasAvailability}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose()
        }
      }}
      onSave={() => {
        onSave(draftUnavailability)
        onClose()
      }}
    >
      <InterviewAvailabilityStep
        applicationPeriod={applicationPeriod}
        interviewWindows={interviewWindows}
        availability={interviewAvailability}
        unavailability={draftUnavailability}
        onUnavailabilityChange={setDraftUnavailability}
      />
    </ApplicationEditDialog>
  )
}
