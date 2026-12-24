import { Button, Popover, PopoverContent, PopoverTrigger, Text, cn } from "@dotkomonline/ui"
import { IconChevronDown, IconX } from "@tabler/icons-react"
import { useRef, useState } from "react"
import type { ApplicationGroup } from "../../hooks/useApplicationGroups"
import { ApplicationGroupLogo } from "./ApplicationGroupLogo"

const LABEL_TRANSITION =
  "shrink-0 overflow-hidden motion-safe:transition-[width,opacity] motion-safe:duration-160 ease-smooth"

interface SelectedGroupsMenuProps {
  selectedGroups: ApplicationGroup[]
  onRemoveGroup: (groupId: string) => void
}

export const SelectedGroupsMenu = ({ selectedGroups, onRemoveGroup }: SelectedGroupsMenuProps) => {
  const trigger = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const hasSelections = selectedGroups.length > 0
  const label = hasSelections ? `${selectedGroups.length} valgt` : "Velg minst én"

  return (
    <Popover open={isOpen && hasSelections} onOpenChange={setIsOpen}>
      <PopoverTrigger
        disabled={!hasSelections}
        render={
          <Button
            type="button"
            variant="unstyled"
            ref={trigger}
            className={cn(
              "min-h-9 overflow-hidden rounded-full px-3 text-sm font-medium tabular-nums",
              "transition-colors duration-160 ease-smooth focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              hasSelections
                ? "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 aria-expanded:bg-emerald-500/20 dark:text-emerald-300"
                : "bg-muted/70 text-muted-foreground"
            )}
          >
            <span id="group-selection-requirement" className="sr-only" aria-live="polite">
              {label}
            </span>
            <span aria-hidden="true" className="flex shrink-0 items-center [interpolate-size:allow-keywords]">
              <span className={cn(LABEL_TRANSITION, hasSelections ? "w-0 opacity-0" : "w-auto opacity-100")}>
                Velg minst én
              </span>
              <span className={cn(LABEL_TRANSITION, hasSelections ? "w-auto opacity-100" : "w-0 opacity-0")}>
                {selectedGroups.length} valgt
              </span>
              <span
                className={cn(
                  LABEL_TRANSITION,
                  "flex items-center",
                  hasSelections ? "w-5 opacity-70" : "w-0 opacity-0"
                )}
              >
                <IconChevronDown className="ml-1.5 size-3.5 group-aria-expanded/button:rotate-180 motion-safe:transition-transform motion-safe:duration-160 ease-smooth" />
              </span>
            </span>
          </Button>
        }
      />
      {hasSelections && (
        <PopoverContent align="end" aria-label="Dine valg" className="max-h-[50dvh] overflow-y-auto">
          <Text size="sm" className="font-medium">
            Dine valg
          </Text>
          {selectedGroups.map((group) => (
            <Button
              key={group.id}
              type="button"
              variant="ghost"
              aria-label={`Fjern ${group.name}`}
              className="h-auto min-h-12 justify-start gap-3 text-left whitespace-normal"
              onClick={() => {
                onRemoveGroup(group.id)

                if (selectedGroups.length === 1) {
                  setIsOpen(false)
                }

                trigger.current?.focus()
              }}
            >
              <ApplicationGroupLogo group={group} className="size-9 rounded-lg" />
              <span className="min-w-0 flex-1 break-words">{group.name}</span>
              <IconX aria-hidden />
            </Button>
          ))}
        </PopoverContent>
      )}
    </Popover>
  )
}
