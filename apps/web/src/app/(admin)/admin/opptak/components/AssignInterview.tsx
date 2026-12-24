import { Button, Dialog, DialogContent, DialogHeader, DialogTitle } from "@dotkomonline/ui"
import { IconCalendarPlus } from "@tabler/icons-react"
import { useState } from "react"
import { useAssignInterviewMutation } from "../mutations"
import { InterviewForm } from "./InterviewForm"

interface AssignInterviewProps {
  groupSelectionId: string
  name: string
  onAssigned?: (startsAt: Date) => void
}

export function AssignInterview({ groupSelectionId, name, onAssigned }: AssignInterviewProps) {
  const [isOpen, setIsOpen] = useState(false)
  const assign = useAssignInterviewMutation(onAssigned)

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
          <InterviewForm
            submitLabel="Sett opp intervju"
            isSaving={assign.isPending}
            error={error}
            onCancel={() => setIsOpen(false)}
            onSave={(interview) => assign.mutate({ groupSelectionId, interview })}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
