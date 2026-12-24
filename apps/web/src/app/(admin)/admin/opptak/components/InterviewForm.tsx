import type { InterviewSlotInput } from "@dotkomonline/rpc/committee-application"
import { Button, Text, TextInput } from "@dotkomonline/ui"
import { formatDate, parseISO } from "date-fns"
import { useState } from "react"
import { INTERVIEW_DATE_OPTIONS } from "./Cells"

const DATE_TIME_FORMAT = "yyyy-MM-dd'T'HH:mm"

interface InterviewFormProps {
  startsAt?: Date
  locationName?: string
  submitLabel: string
  isSaving: boolean
  error?: string
  onCancel: () => void
  onSave: (slot: InterviewSlotInput) => void
}

export function InterviewForm({
  startsAt,
  locationName = "",
  submitLabel,
  isSaving,
  error,
  onCancel,
  onSave,
}: InterviewFormProps) {
  const [time, setTime] = useState(() =>
    startsAt === undefined ? "" : formatDate(startsAt, DATE_TIME_FORMAT, INTERVIEW_DATE_OPTIONS)
  )
  const [room, setRoom] = useState(locationName)
  const start = parseISO(time, INTERVIEW_DATE_OPTIONS)
  const isValidTime =
    time !== "" &&
    !Number.isNaN(start.getTime()) &&
    formatDate(start, DATE_TIME_FORMAT, INTERVIEW_DATE_OPTIONS) === time

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()

        if (isValidTime && room.trim() !== "" && !isSaving) {
          onSave({ startsAt: new Date(start.getTime()), locationName: room.trim() })
        }
      }}
    >
      <div className="flex flex-col gap-3 px-3">
        <TextInput
          id="interview-start"
          type="datetime-local"
          label="Dato og tid"
          value={time}
          onChange={(event) => setTime(event.target.value)}
          error={time !== "" && !isValidTime ? "Velg et gyldig tidspunkt i norsk tid." : undefined}
          required
        />
        <TextInput
          id="interview-room"
          label="Rom"
          value={room}
          onChange={(event) => setRoom(event.target.value)}
          required
        />
        {error !== undefined && (
          <Text role="alert" className="text-sm text-destructive">
            {error}
          </Text>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="button" className="h-11 flex-1" variant="outline" onClick={onCancel} disabled={isSaving}>
          Avbryt
        </Button>
        <Button
          type="submit"
          className="h-11 flex-1"
          variant="default"
          disabled={!isValidTime || room.trim() === "" || isSaving}
        >
          {isSaving ? "Lagrer…" : submitLabel}
        </Button>
      </div>
    </form>
  )
}
