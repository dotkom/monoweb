"use client"

import { SaveStatus } from "@admin/components/SaveStatus"
import {
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES,
  type CommitteeApplicationInterviewDuration,
} from "@dotkomonline/rpc/committee-application"
import { Button, Text, Title, ToggleGroup, ToggleGroupItem } from "@dotkomonline/ui"
import { IconLock } from "@tabler/icons-react"

const INTERVIEW_DURATIONS: CommitteeApplicationInterviewDuration[] = ["MINUTES_20", "MINUTES_30"]

type AvailabilityCalendarHeaderProps = {
  committeeName: string
  interviewDuration: CommitteeApplicationInterviewDuration
  isSaving: boolean
  hasSaveError: boolean
  hasIncompleteRoom: boolean
  readOnlyReason?: string
  onInterviewDurationChange: (interviewDuration: CommitteeApplicationInterviewDuration) => void
  onFillRooms: () => void
}

export function AvailabilityCalendarHeader({
  committeeName,
  interviewDuration,
  isSaving,
  hasSaveError,
  hasIncompleteRoom,
  readOnlyReason,
  onInterviewDurationChange,
  onFillRooms,
}: AvailabilityCalendarHeaderProps) {
  const canFillRooms = readOnlyReason === undefined && hasIncompleteRoom

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Title element="h2" size="md">
          Tilgjengelighet for {committeeName}
        </Title>
        {readOnlyReason === undefined ? (
          <SaveStatus
            isSaving={isSaving}
            isDirty={hasSaveError}
            isPersisted={!hasIncompleteRoom}
            labels={{ unpersisted: "Velg et rom for å lagre" }}
          />
        ) : (
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <IconLock size={16} />
            <Text className="text-sm">{readOnlyReason}</Text>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Text element="span" id="interview-duration" className="text-sm font-medium">
          Lengde per intervju
        </Text>
        <ToggleGroup
          aria-labelledby="interview-duration"
          color="blue"
          size="lg"
          multiple={false}
          disabled={readOnlyReason !== undefined}
          value={[interviewDuration]}
          onValueChange={([value]) => {
            const selectedDuration = INTERVIEW_DURATIONS.find((duration) => duration === value)

            if (selectedDuration !== undefined) {
              onInterviewDurationChange(selectedDuration)
            }
          }}
        >
          {INTERVIEW_DURATIONS.map((duration) => (
            <ToggleGroupItem key={duration} value={duration} indicator="check" className="w-24 disabled:opacity-80">
              {COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[duration]} min
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {canFillRooms && (
          <Button variant="outline" className="ml-auto" onClick={onFillRooms}>
            Fyll inn rom
          </Button>
        )}
      </div>
    </div>
  )
}
