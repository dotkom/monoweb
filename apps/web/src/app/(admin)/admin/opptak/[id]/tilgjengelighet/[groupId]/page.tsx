"use client"

import { useAuthorization } from "@admin/auth/authorization-context"
import { useGroupAbbreviationMap } from "@admin/grupper/queries"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import {
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES,
  type CommitteeApplicationInterviewDuration,
} from "@dotkomonline/rpc/committee-application"
import { canSetCommitteeApplicationInterviewBlocks } from "@dotkomonline/rpc/committee-application-permissions"
import { hasValidMazemapRoom } from "@dotkomonline/rpc/mazemap"
import { differenceInMinutes } from "date-fns"
import { useParams } from "next/navigation"
import { useMemo, useRef, useState } from "react"
import { useDebouncedCallback } from "use-debounce"
import { useSyncInterviewBlocksMutation } from "../../../mutations"
import {
  useApplicationGroupInterviewBlocksQuery,
  useApplicationPeriodGroupsQuery,
  useHasPassed,
} from "../../../queries"
import { useApplicationContext } from "../../provider"
import { AvailabilityCalendar, type AvailabilitySlot } from "./components/AvailabilityCalendar"
import { AvailabilityCalendarHeader } from "./components/AvailabilityCalendarHeader"
import { InterviewDurationChangeDialog } from "./components/InterviewDurationChangeDialog"

const APPLICATION_PERIOD_CLOSED_MESSAGE = "Søknadsperioden er over. Tilgjengelighet kan ikke lenger endres."
const NO_PERMISSION_MESSAGE = "Du har ikke tilgang til å endre tilgjengeligheten for denne komitéen"

const AUTOSAVE_DELAY_MS = 800

type AvailabilityDraft = {
  slots: AvailabilitySlot[]
  interviewDuration: CommitteeApplicationInterviewDuration
}

const isSlotShorterThanInterviewDuration = (
  slot: AvailabilitySlot,
  interviewDuration: CommitteeApplicationInterviewDuration
) =>
  differenceInMinutes(new Date(slot.end), new Date(slot.start)) <
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[interviewDuration]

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
  const canEdit =
    applicationGroup !== undefined &&
    canSetCommitteeApplicationInterviewBlocks(
      authorization,
      applicationGroup.representativeIds,
      application.organizerIds,
      applicationGroup.groupId
    )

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

  const fillRoomsRef = useRef<(() => void) | null>(null)
  const [draft, setDraft] = useState<AvailabilityDraft | null>(null)
  const [pendingInterviewDuration, setPendingInterviewDuration] =
    useState<CommitteeApplicationInterviewDuration | null>(null)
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

  const tooShortSlotsForPendingDuration =
    pendingInterviewDuration === null
      ? []
      : slots.filter((slot) => isSlotShorterThanInterviewDuration(slot, pendingInterviewDuration))

  const changeInterviewDuration = (duration: CommitteeApplicationInterviewDuration) => {
    if (duration === interviewDuration) {
      return
    }

    if (slots.some((slot) => isSlotShorterThanInterviewDuration(slot, duration))) {
      setPendingInterviewDuration(duration)

      return
    }

    update({ slots, interviewDuration: duration })
  }

  const confirmInterviewDurationChange = () => {
    if (pendingInterviewDuration === null) {
      return
    }

    update({
      slots: slots.filter((slot) => !isSlotShorterThanInterviewDuration(slot, pendingInterviewDuration)),
      interviewDuration: pendingInterviewDuration,
    })
    setPendingInterviewDuration(null)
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
        onInterviewDurationChange={changeInterviewDuration}
        onFillRooms={() => {
          fillRoomsRef.current?.()
        }}
      />

      <AvailabilityCalendar
        period={application}
        interviewDuration={interviewDuration}
        selected={slots}
        readOnlyReason={readOnlyReason}
        fillRoomsRef={fillRoomsRef}
        onChange={(selected) => update({ slots: selected, interviewDuration })}
      />

      <InterviewDurationChangeDialog
        interviewDuration={pendingInterviewDuration}
        tooShortSlots={tooShortSlotsForPendingDuration}
        onConfirm={confirmInterviewDurationChange}
        onCancel={() => setPendingInterviewDuration(null)}
      />
    </div>
  )
}
