"use client"

import { canSetCommitteeApplicationInterviewBlocks } from "@dotkomonline/rpc/committee-application-permissions"
import { useAuthorization } from "@admin/auth/authorization-context"
import { useGroupAbbreviationMap } from "@admin/grupper/queries"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import type { CommitteeApplicationInterviewDuration } from "@dotkomonline/rpc/committee-application"
import { hasValidMazemapRoom } from "@dotkomonline/rpc/mazemap"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { useDebouncedCallback } from "use-debounce"
import { useSyncInterviewBlocksMutation } from "../../../mutations"
import {
  useApplicationGroupInterviewBlocksQuery,
  useApplicationPeriodGroupsQuery,
  useHasPassed,
} from "../../../queries"
import { useApplicationContext } from "../../provider"
import { AvailabilityCalendarHeader } from "./components/AvailabilityCalendarHeader"
import { AvailabilityCalendar, type AvailabilitySlot } from "./components/AvailabilityCalendar"

const APPLICATION_PERIOD_CLOSED_MESSAGE = "Søknadsperioden er over. Tilgjengelighet kan ikke lenger endres."
const NO_PERMISSION_MESSAGE = "Du har ikke tilgang til å endre tilgjengeligheten for denne komitéen"

const AUTOSAVE_DELAY_MS = 800

type AvailabilityDraft = {
  slots: AvailabilitySlot[]
  interviewDuration: CommitteeApplicationInterviewDuration
}

export default function ApplicationGroupCalendarPage() {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()
  const { application } = useApplicationContext()
  const { applicationGroups } = useApplicationPeriodGroupsQuery(application.id)
  const { interviewBlocks, isSuccess } = useApplicationGroupInterviewBlocksQuery(groupId)
  const { abbreviationBySlug } = useGroupAbbreviationMap()
  const syncInterviewBlocks = useSyncInterviewBlocksMutation(groupId)

  const authorization = useAuthorization()

  const isApplicationPeriodClosed = useHasPassed(application.applicationsCloseAt)

  const applicationGroup = applicationGroups.find((candidate) => candidate.id === groupId)
  const canEdit = canSetCommitteeApplicationInterviewBlocks(authorization)

  const readOnlyReason = isApplicationPeriodClosed
    ? APPLICATION_PERIOD_CLOSED_MESSAGE
    : !canEdit
      ? NO_PERMISSION_MESSAGE
      : undefined

  const committeeName =
    applicationGroup === undefined
      ? null
      : (abbreviationBySlug.get(applicationGroup.groupId) ?? applicationGroup.groupId)

  useBreadcrumbLabel(
    breadcrumbPath("opptak", id, "tilgjengelighet", groupId),
    committeeName,
    breadcrumbPath("opptak", id, "tilgjengelighet")
  )

  const storedSlots = useMemo<AvailabilitySlot[]>(
    () =>
      interviewBlocks.map((block) => ({
        id: block.id,
        start: block.startsAt.toISOString(),
        end: block.endsAt.toISOString(),
        room: block.locationName,
        link: block.locationUrl,
      })),
    [interviewBlocks]
  )

  const [draft, setDraft] = useState<AvailabilityDraft | null>(null)
  const save = useDebouncedCallback(
    (changes: AvailabilityDraft) => {
      const interviewBlocks = changes.slots.map((slot) => ({
        id: slot.id,
        startsAt: new Date(slot.start),
        endsAt: new Date(slot.end),
        locationName: slot.room.trim(),
        locationUrl: slot.link.trim(),
      }))

      syncInterviewBlocks.mutate(
        {
          applicationGroupId: groupId,
          interviewDuration: changes.interviewDuration,
          interviewBlocks,
        },
        {
          onSuccess: () => {
            // You might have edited the calendar again while this save was in flight.
            setDraft((current) => (current === changes ? null : current))
          },
        }
      )
    },
    AUTOSAVE_DELAY_MS,
    { flushOnExit: true }
  )

  if (!isSuccess || applicationGroup === undefined || committeeName === null) {
    return null
  }

  const slots = draft?.slots ?? storedSlots
  const interviewDuration = draft?.interviewDuration ?? applicationGroup.interviewDuration
  const hasIncompleteRoom = slots.some((slot) => !hasValidMazemapRoom(slot.room, slot.link))
  const hasSaveError = syncInterviewBlocks.isError && !save.isPending()

  const update = (changes: AvailabilityDraft) => {
    if (readOnlyReason !== undefined) {
      return
    }

    setDraft(changes)

    if (changes.slots.some((slot) => !hasValidMazemapRoom(slot.room, slot.link))) {
      save.cancel()
      return
    }

    save(changes)
  }

  return (
    <div className="flex flex-col gap-4">
      <AvailabilityCalendarHeader
        committeeName={committeeName}
        interviewDuration={interviewDuration}
        isSaving={draft !== null && !hasSaveError && !hasIncompleteRoom}
        hasSaveError={hasSaveError}
        hasIncompleteRoom={hasIncompleteRoom}
        readOnlyReason={readOnlyReason}
        onInterviewDurationChange={(duration) => update({ slots, interviewDuration: duration })}
      />

      <AvailabilityCalendar
        period={application}
        interviewDuration={interviewDuration}
        selected={slots}
        readOnlyReason={readOnlyReason}
        onChange={(selected) => update({ slots: selected, interviewDuration })}
      />
    </div>
  )
}
