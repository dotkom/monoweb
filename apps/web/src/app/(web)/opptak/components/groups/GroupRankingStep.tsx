import { Button, Text, Title } from "@dotkomonline/ui"
import { IconChevronDown, IconChevronUp, IconCircles, IconDiamond } from "@tabler/icons-react"
import { useLayoutEffect, useRef } from "react"
import type { ApplicationGroup } from "../../hooks/useApplicationGroups"
import { GroupDetailsDialog } from "./GroupDetailsDialog"
import { ApplicationGroupLogo } from "./ApplicationGroupLogo"

const REORDER_DURATION = 320

interface GroupRankingStepProps {
  selectedExclusiveGroups: ApplicationGroup[]
  selectedAdditiveGroups: ApplicationGroup[]
  onMoveGroup: (groupId: string, direction: -1 | 1) => void
}

export const GroupRankingStep = ({
  selectedExclusiveGroups,
  selectedAdditiveGroups,
  onMoveGroup,
}: GroupRankingStepProps) => {
  const canReorder = selectedExclusiveGroups.length > 1
  const rankingList = useRef<HTMLOListElement>(null)
  const previousPositions = useRef(new Map<Element, number>())
  const movingRow = useRef<Element | null>(null)

  const moveGroup = (groupIndex: number, direction: -1 | 1) => {
    const list = rankingList.current

    if (list !== null && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      movingRow.current = list.children[groupIndex]

      // We measure the visible positions so another click can pick up mid-animation.
      for (const row of list.children) {
        previousPositions.current.set(row, row.getBoundingClientRect().top)
      }
    }

    onMoveGroup(selectedExclusiveGroups[groupIndex].id, direction)
  }

  useLayoutEffect(() => {
    for (const [row, previousTop] of previousPositions.current) {
      for (const animation of row.getAnimations()) {
        animation.cancel()
      }

      const distance = previousTop - row.getBoundingClientRect().top

      if (distance === 0) {
        continue
      }

      const isMoving = row === movingRow.current
      const background = isMoving ? "color-mix(in oklab, var(--color-violet-400) 25%, var(--card))" : "var(--card)"

      row.animate(
        {
          transform: [`translateY(${distance}px)`, "translateY(0)"],
          backgroundColor: [background, "var(--card)"],
          zIndex: isMoving ? [1, 1] : [0, 0],
        },
        {
          duration: REORDER_DURATION,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        }
      )
    }

    previousPositions.current.clear()
    movingRow.current = null
  })

  return (
    <div className="flex flex-col gap-6">
      {selectedExclusiveGroups.length > 0 && (
        <section className="flex flex-col gap-3" aria-label="Enten-eller-grupper">
          <Text className="text-sm leading-relaxed text-muted-foreground">
            {canReorder
              ? "Sett rekkefølgen du foretrekker. Du kan få tilbud om plass i hvilken som helst av disse gruppene, men bare bli tatt opp i én."
              : "Du har valgt én enten-eller-gruppe."}
          </Text>
          <Title element="h2" size="sm" className="flex items-center gap-2">
            <IconDiamond className="size-5 text-blue-600 dark:text-blue-300" aria-hidden="true" />
            Enten-eller
          </Title>
          <ol
            ref={rankingList}
            className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-card"
            aria-label="Rekkefølge på grupper"
          >
            {selectedExclusiveGroups.map((group, groupIndex) => (
              <li key={group.id} className="relative flex flex-wrap items-center gap-3 bg-card px-3 py-3 sm:px-4">
                <Text
                  element="span"
                  className="w-4 shrink-0 text-sm tabular-nums text-muted-foreground"
                  aria-hidden="true"
                >
                  {groupIndex + 1}.
                </Text>
                <div className="min-w-32 flex-1">
                  <GroupPreview group={group} />
                </div>
                {canReorder && (
                  <div className="ml-auto flex shrink-0 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xl"
                      aria-label={`Flytt ${group.name} opp`}
                      disabled={groupIndex === 0}
                      onClick={() => moveGroup(groupIndex, -1)}
                    >
                      <IconChevronUp className="size-5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xl"
                      aria-label={`Flytt ${group.name} ned`}
                      disabled={groupIndex === selectedExclusiveGroups.length - 1}
                      onClick={() => moveGroup(groupIndex, 1)}
                    >
                      <IconChevronDown className="size-5" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      {selectedAdditiveGroups.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="unranked-groups-title">
          <Title element="h2" size="sm" id="unranked-groups-title" className="flex items-center gap-2">
            <IconCircles className="size-5 text-violet-600 dark:text-violet-300" aria-hidden="true" />
            Både-og
          </Title>
          <Text className="text-sm text-muted-foreground">
            Disse er også med i søknaden, men trenger ingen rekkefølge.
          </Text>
          <ul className="flex flex-wrap gap-2" aria-label="Valgte både-og-grupper">
            {selectedAdditiveGroups.map((group) => (
              <li key={group.id} className="min-w-0 rounded-lg bg-muted/50 px-3 py-3">
                <GroupPreview group={group} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const GroupPreview = ({ group }: { group: ApplicationGroup }) => (
  <div className="flex items-center gap-2.5">
    <ApplicationGroupLogo group={group} />
    <div className="min-w-0">
      <Text size="sm" className="break-words font-medium">
        {group.name}
      </Text>
      <GroupDetailsDialog
        group={group}
        className="min-h-6 cursor-pointer text-xs text-muted-foreground underline underline-offset-4"
      />
    </div>
  </div>
)
