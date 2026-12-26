"use client"

import { Button, Dialog, DialogContent, DialogHeader, DialogTitle } from "@dotkomonline/ui"
import { tz } from "@date-fns/tz"
import { COMMITTEE_APPLICATION_TIME_ZONE } from "@dotkomonline/rpc/committee-application"
import { IconCalendarPlus } from "@tabler/icons-react"
import { format, parseISO } from "date-fns"
import { useState } from "react"
import { useApplicationContext } from "@admin/opptak/[id]/provider"
import { useAssignInterviewMutation } from "../mutations"
import { InterviewForm } from "./InterviewForm"

interface AssignInterviewProps {
  groupSelectionId: string
  name: string
  onAssigned?: (startsAt: Date) => void
}

export function AssignInterview({ groupSelectionId, name, onAssigned }: AssignInterviewProps) {
  const { application } = useApplicationContext()
  const [isOpen, setIsOpen] = useState(false)
  const assign = useAssignInterviewMutation(onAssigned)
  const interviewStartDate = format(application.interviewsStartDate, "yyyy-MM-dd", { in: tz("UTC") })
  const defaultStartsAt = parseISO(`${interviewStartDate}T${application.interviewsStartTime}`, {
    in: tz(COMMITTEE_APPLICATION_TIME_ZONE),
  })

  let error: string | undefined

  if (assign.error?.data?.code === "CONFLICT") {
    error = assign.error.message
  } else if (assign.isError) {
    error = "Kunne ikke sette opp intervjuet. Prøv igjen."
  }

  return (
    <>
      <Button
        variant="outline"
        className="h-9 text-sm"
        icon={<IconCalendarPlus className="size-4" />}
        onClick={() => {
          assign.reset()
          setIsOpen(true)
        }}
      >
        Sett opp intervju
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="gap-4 p-2 sm:p-2 dark:bg-stone-800">
          <DialogHeader className="px-3 pt-2">
            <DialogTitle className="wrap-anywhere">Sett opp intervju med {name}</DialogTitle>
          </DialogHeader>
          {isOpen && (
            <InterviewForm
              submitLabel="Sett opp intervju"
              description="Avtal tidspunktet med søkeren før du setter opp intervjuet."
              startsAt={defaultStartsAt}
              isSaving={assign.isPending}
              error={error}
              onCancel={() => setIsOpen(false)}
              onSave={(interview) => assign.mutate({ groupSelectionId, interview })}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
