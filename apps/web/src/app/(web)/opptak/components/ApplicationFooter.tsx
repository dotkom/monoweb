import { Button, cn } from "@dotkomonline/ui"
import { IconArrowNarrowLeft, IconArrowNarrowRight } from "@tabler/icons-react"
import type { Ref } from "react"
import styles from "../ApplicationFlow.module.css"
import { GroupReviewButton } from "./GroupReviewButton"

interface ApplicationFooterProps {
  ref: Ref<HTMLElement>
  onBack?: () => void
  canContinue: boolean
  isPending: boolean
  showScrollHint: boolean
  nextLabel: string
  pendingLabel?: string
}

export const ApplicationFooter = ({
  ref,
  onBack,
  canContinue,
  isPending,
  showScrollHint,
  nextLabel,
  pendingLabel = "Sender søknaden…",
}: ApplicationFooterProps) => {
  return (
    <footer ref={ref} className={cn(styles.footer, "sticky bottom-0 z-30 flex gap-3 pt-4")}>
      {onBack !== undefined && (
        <Button type="button" variant="outline" size="xl" disabled={isPending} onClick={onBack} className="h-16 flex-1">
          <IconArrowNarrowLeft className="size-5" />
          Tilbake
        </Button>
      )}

      {showScrollHint ? (
        <GroupReviewButton />
      ) : (
        <Button type="submit" variant="default" size="xl" disabled={!canContinue || isPending} className="h-16 flex-1">
          {isPending ? pendingLabel : nextLabel}
          <IconArrowNarrowRight className="size-5" />
        </Button>
      )}
    </footer>
  )
}
