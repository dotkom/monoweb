import type { CommitteeApplicationInterviewAvailability as Interval } from "@dotkomonline/rpc/committee-application"
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Text,
  TextInput,
} from "@dotkomonline/ui"
import { useState, type FormEvent } from "react"
import { format } from "date-fns"
import { parseLocalInterviewAvailability } from "../../interview-availability"

interface ManualEntryDialogProps {
  initial: Interval
  isEditing: boolean
  firstDay: Date
  lastDay: Date
  getError: (interval: Interval) => string | null
  onSave: (interval: Interval | null) => void
  onClose: () => void
}

export const ManualEntryDialog = ({
  initial,
  isEditing,
  firstDay,
  lastDay,
  getError,
  onSave,
  onClose,
}: ManualEntryDialogProps) => {
  const [date, setDate] = useState(() => format(initial.startsAt, "yyyy-MM-dd"))
  const [startsAt, setStartsAt] = useState(() => format(initial.startsAt, "HH:mm"))
  const [endsAt, setEndsAt] = useState(() => format(initial.endsAt, "HH:mm"))
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()

    const interval = parseLocalInterviewAvailability(date, startsAt, endsAt)
    const error = getError(interval)
    setErrorMessage(error)

    if (error === null) {
      onSave(interval)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose()
        }
      }}
    >
      <DialogContent size="lg" className="overflow-y-auto ring-0">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Endre tidsrom" : "Legg til tidspunkt manuelt"}</DialogTitle>
          <DialogDescription>Velg et tidsrom du ikke kan møte, innenfor de oppsatte intervjutidene.</DialogDescription>
        </DialogHeader>

        <form noValidate className="flex flex-col gap-5" onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-1">
              <TextInput
                id="availability-date"
                type="date"
                label="Dato"
                min={format(firstDay, "yyyy-MM-dd")}
                max={format(lastDay, "yyyy-MM-dd")}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
            <TextInput
              id="availability-start"
              type="time"
              label="Fra"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
            <TextInput
              id="availability-end"
              type="time"
              label="Til"
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </div>
          {errorMessage !== null && (
            <Text role="alert" className="text-sm text-destructive">
              {errorMessage}
            </Text>
          )}

          <div className="flex justify-end gap-2">
            {isEditing && (
              <Button type="button" variant="destructive" className="mr-auto h-11" onClick={() => onSave(null)}>
                Fjern
              </Button>
            )}
            <DialogClose type="button" className="h-11">
              Avbryt
            </DialogClose>
            <Button type="submit" variant="default" className="h-11">
              {isEditing ? "Lagre" : "Legg til tidsrom"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
