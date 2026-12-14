import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  RichText,
} from "@dotkomonline/ui"
import type { ApplicationGroup } from "../../hooks/useApplicationGroups"
import { ApplicationGroupLogo } from "./ApplicationGroupLogo"

interface GroupDetailsDialogProps {
  group: ApplicationGroup
  className?: string
}

export const getGroupDescription = (group: ApplicationGroup) =>
  group.description.trim() || "Denne gruppen har ikke lagt til en beskrivelse ennå."

export const GroupDetailsDialog = ({ group, className }: GroupDetailsDialogProps) => (
  <Dialog>
    <DialogTrigger
      render={
        <Button type="button" variant="unstyled" className={className} aria-label={`Les mer om ${group.name}`}>
          Les mer
        </Button>
      }
    />
    <DialogContent size="xl" aria-describedby={undefined}>
      <DialogHeader className="flex-row items-center gap-4">
        <ApplicationGroupLogo group={group} className="size-16 rounded-md" />
        <DialogTitle className="min-w-0 break-words">{group.name}</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <RichText content={getGroupDescription(group)} />
      </DialogBody>
      <DialogFooter>
        <DialogClose type="button" variant="outline">
          Lukk
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>
)
