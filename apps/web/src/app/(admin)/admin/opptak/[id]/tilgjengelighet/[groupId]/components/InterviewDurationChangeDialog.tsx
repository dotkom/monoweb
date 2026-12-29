"use client"

import { formatInterval } from "../../../../components/Cells"
import type { AvailabilitySlot } from "./AvailabilityCalendar"
import {
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES,
  type CommitteeApplicationInterviewDuration,
} from "@dotkomonline/rpc/committee-application"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@dotkomonline/ui"

type InterviewDurationChangeDialogProps = {
  interviewDuration: CommitteeApplicationInterviewDuration | null
  tooShortSlots: AvailabilitySlot[]
  onConfirm: () => void
  onCancel: () => void
}

export function InterviewDurationChangeDialog({
  interviewDuration,
  tooShortSlots,
  onConfirm,
  onCancel,
}: InterviewDurationChangeDialogProps) {
  if (interviewDuration === null) {
    return null
  }

  const durationMinutes = COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[interviewDuration]
  const isSingleSlot = tooShortSlots.length === 1
  const sortedSlots = tooShortSlots.toSorted((firstSlot, secondSlot) => firstSlot.start.localeCompare(secondSlot.start))

  return (
    <AlertDialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onCancel()
        }
      }}
    >
      <AlertDialogContent size="md">
        <AlertDialogHeader>
          <AlertDialogTitle>Bytt til {durationMinutes} minutter per intervju?</AlertDialogTitle>
          <AlertDialogDescription>
            {isSingleSlot
              ? `Én intervjutid er kortere enn ${durationMinutes} minutter. Den kan ikke brukes med den nye lengden, og blir fjernet hvis du bytter.`
              : `${tooShortSlots.length} intervjutider er kortere enn ${durationMinutes} minutter. De kan ikke brukes med den nye lengden, og blir fjernet hvis du bytter.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="flex flex-col gap-1 text-sm tabular-nums">
          {sortedSlots.map((slot) => (
            <li key={slot.id}>
              {formatInterval({ startsAt: new Date(slot.start), endsAt: new Date(slot.end) })}
              {slot.room !== "" && ` · ${slot.room}`}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary">Avbryt</AlertDialogCancel>
          <AlertDialogAction destructive onClick={onConfirm}>
            Bytt og fjern {isSingleSlot ? "tiden" : "tidene"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
