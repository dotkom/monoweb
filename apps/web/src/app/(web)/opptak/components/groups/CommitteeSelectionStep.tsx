import {
  COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS as MAX_EXCLUSIVE_GROUPS,
  CommitteeApplicationGroupTypeSchema,
} from "@dotkomonline/rpc/committee-application"
import { FieldSet, Text, Title, cn } from "@dotkomonline/ui"
import { useEffect, useRef, useState } from "react"
import { IconCircles, IconDiamond } from "@tabler/icons-react"
import type { ApplicationGroup } from "../../hooks/useApplicationGroups"
import { GroupSelectionCard } from "./GroupSelectionCard"

const GroupType = CommitteeApplicationGroupTypeSchema.enum

interface CommitteeSelectionStepProps {
  groups: ApplicationGroup[]
  selectedGroupIds: string[]
  groupType?: ApplicationGroup["type"]
  onSelectionChange: (groupId: string, checked: boolean) => void
}

export const CommitteeSelectionStep = ({
  groups,
  selectedGroupIds,
  groupType,
  onSelectionChange,
}: CommitteeSelectionStepProps) => {
  const exclusiveListEnd = useRef<HTMLDivElement>(null)
  const [shuffledGroups] = useState(() => {
    const shuffled = [...groups]

    for (let index = shuffled.length - 1; index > 0; index--) {
      const randomIndex = Math.floor(Math.random() * (index + 1))
      const group = shuffled[index]
      shuffled[index] = shuffled[randomIndex]
      shuffled[randomIndex] = group
    }

    return shuffled
  })
  const exclusiveGroups = shuffledGroups.filter((group) => group.type === GroupType.EXCLUSIVE)
  const additiveGroups = shuffledGroups.filter((group) => group.type === GroupType.ADDITIVE)
  const selectedExclusiveGroupCount = exclusiveGroups.filter((group) => selectedGroupIds.includes(group.id)).length
  const isExclusiveLimitReached = selectedExclusiveGroupCount >= MAX_EXCLUSIVE_GROUPS
  const shouldShowExclusiveGroups =
    exclusiveGroups.length > 0 && (groupType === undefined || groupType === GroupType.EXCLUSIVE)
  const shouldShowAdditiveGroups =
    additiveGroups.length > 0 && (groupType === undefined || groupType === GroupType.ADDITIVE)

  const renderGroup = (group: ApplicationGroup) => {
    const isSelected = selectedGroupIds.includes(group.id)
    const isDisabled = group.type === GroupType.EXCLUSIVE && isExclusiveLimitReached && !isSelected

    return (
      <GroupSelectionCard
        key={group.id}
        group={group}
        checked={isSelected}
        disabled={isDisabled}
        onSelectionChange={onSelectionChange}
      />
    )
  }

  return (
    <div className="flex flex-col gap-8 sm:gap-12">
      <Text className="text-sm leading-relaxed text-muted-foreground">
        Velg komiteene du vil søke på. Du kan få tilbud i maksimalt én enten-eller-gruppe og flere både-og-grupper. Les
        mer for å bli bedre kjent med hver gruppe.
      </Text>
      {shouldShowExclusiveGroups && (
        <FieldSet aria-describedby="exclusive-groups-description" className="min-w-0">
          <Title element="legend" size="md">
            <span className="inline-flex items-center gap-2">
              <IconDiamond className="size-5 shrink-0 text-blue-600 dark:text-blue-300" aria-hidden="true" />
              Enten-eller
            </span>
          </Title>

          <Text id="exclusive-groups-description" className="text-sm text-muted-foreground">
            Du kan få ett tilbud om plass, og alle gruppene du velger er aktuelle.
          </Text>

          <div className="grid gap-3 sm:grid-cols-2">{exclusiveGroups.map(renderGroup)}</div>
          <div ref={exclusiveListEnd} data-exclusive-list-end className="h-px" aria-hidden="true" />
        </FieldSet>
      )}

      {shouldShowAdditiveGroups && (
        <FieldSet aria-describedby="additive-groups-description" className="min-w-0">
          <Title element="legend" size="md">
            <span className="inline-flex items-center gap-2">
              <IconCircles className="size-5 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
              Både-og
            </span>
          </Title>

          <Text id="additive-groups-description" className="text-sm text-muted-foreground">
            Søk på så mange du vil. Du kan bli tatt opp i flere av disse, også i tillegg til en enten-eller-gruppe.
          </Text>

          <div className="grid gap-3 sm:grid-cols-2">{additiveGroups.map(renderGroup)}</div>
        </FieldSet>
      )}

      {shouldShowExclusiveGroups && isExclusiveLimitReached && (
        <SelectionLimit listEnd={exclusiveListEnd} hasAdditiveGroups={shouldShowAdditiveGroups} />
      )}
    </div>
  )
}

interface SelectionLimitProps {
  listEnd: React.RefObject<HTMLDivElement | null>
  hasAdditiveGroups: boolean
}

const SelectionLimit = ({ listEnd, hasAdditiveGroups }: SelectionLimitProps) => {
  const [isBeforeExclusiveListEnd, setIsBeforeExclusiveListEnd] = useState(true)

  useEffect(() => {
    const element = listEnd.current

    if (element === null) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]

        if (entry !== undefined && entry.rootBounds !== null) {
          setIsBeforeExclusiveListEnd(entry.boundingClientRect.top > entry.rootBounds.bottom)
        }
      },
      { rootMargin: "0px 0px -120px 0px" }
    )
    observer.observe(element)

    return () => {
      observer.disconnect()
    }
  }, [listEnd])

  return (
    <div className="sticky bottom-24 z-31 h-0">
      <aside
        role="status"
        aria-hidden={!isBeforeExclusiveListEnd}
        inert={!isBeforeExclusiveListEnd}
        className={cn(
          "mx-auto w-fit max-w-full -translate-y-full rounded-xl border bg-card px-4 py-3 shadow-md",
          isBeforeExclusiveListEnd ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      >
        <Text className="text-sm font-medium">
          Du kan bare velge {MAX_EXCLUSIVE_GROUPS}{" "}
          <span className="ml-0.5 inline-flex items-center gap-1 align-bottom">
            <IconDiamond className="size-4 text-blue-600 dark:text-blue-300" aria-hidden="true" />
            enten-eller-grupper
          </span>
        </Text>
        {hasAdditiveGroups && (
          <Text className="text-sm text-muted-foreground">Du kan fortsatt velge både-og-grupper.</Text>
        )}
      </aside>
    </div>
  )
}
