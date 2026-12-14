import { Card, Label, RichText, Title, cn } from "@dotkomonline/ui"
import { IconCheck } from "@tabler/icons-react"
import { useId } from "react"
import type { ApplicationGroup } from "../../hooks/useApplicationGroups"
import { ApplicationGroupLogo } from "./ApplicationGroupLogo"
import { getGroupDescription, GroupDetailsDialog } from "./GroupDetailsDialog"

interface GroupSelectionCardProps {
  group: ApplicationGroup
  checked: boolean
  disabled?: boolean
  onSelectionChange: (groupId: string, checked: boolean) => void
}

export const GroupSelectionCard = ({
  group,
  checked,
  disabled = false,
  onSelectionChange,
}: GroupSelectionCardProps) => {
  const checkboxId = useId()
  const titleId = useId()

  return (
    <Card
      className={cn(
        "relative min-w-0 gap-0 rounded-md py-0 ring-0 transition-colors",
        "bg-linear-to-t from-background/85 via-background/55 to-transparent",
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
        !checked && "bg-blue-100/85 dark:bg-stone-800 saturate-60",
        !checked &&
          !disabled &&
          "hover:bg-blue-100 dark:hover:bg-stone-800 hover:from-background/65 hover:via-background/45",
        checked &&
          "bg-violet-200 dark:bg-violet-900/55 from-background/50 via-background/30 dark:from-background/50 dark:via-background/25 shadow-lg"
      )}
    >
      <input
        id={checkboxId}
        type="checkbox"
        name="applicationGroups"
        value={group.id}
        checked={checked}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby="group-selection-requirement"
        onChange={(event) => onSelectionChange(group.id, event.target.checked)}
        className="sr-only"
      />
      <Label
        htmlFor={checkboxId}
        className={cn(
          "flex flex-1 flex-col items-start gap-0 px-3 py-2.5 text-left select-none",
          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
        )}
      >
        <div className="mb-2 flex w-full items-start justify-between">
          <ApplicationGroupLogo group={group} className="size-8 rounded-md p-0.5" />
          {checked && <IconCheck aria-hidden="true" className="size-5 dark:text-violet-200" />}
        </div>
        <Title element="h3" size="sm" id={titleId} className="max-w-full break-words">
          {group.name}
        </Title>
        <div inert className="pointer-events-none mt-1 min-w-0 self-stretch">
          <RichText
            content={getGroupDescription(group)}
            hideToggleButton
            className={cn(
              "line-clamp-2 text-sm leading-5 text-muted-foreground [&_p:empty]:hidden [&_p]:my-0",
              checked && "dark:text-violet-100/85"
            )}
          />
        </div>
      </Label>

      <GroupDetailsDialog
        group={group}
        className={cn(
          "min-h-11 w-full cursor-pointer text-sm font-medium transition-colors",
          !checked && "hover:bg-blue-100 dark:hover:bg-stone-800",
          checked && "hover:bg-violet-200 dark:text-violet-100 dark:hover:bg-violet-400/15"
        )}
      />
    </Card>
  )
}
