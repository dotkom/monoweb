import { Text, Timeline, TimelineDot, TimelineItem, Title, cn } from "@dotkomonline/ui"
import { useEffect, type ReactNode } from "react"
import styles from "../ApplicationFlow.module.css"

interface ApplicationHeaderProps {
  periodName: string
  titles: string[]
  stepIndex: number
  shouldShowTimeline?: boolean
  children?: ReactNode
}

export const ApplicationHeader = ({
  periodName,
  titles,
  stepIndex,
  shouldShowTimeline = true,
  children,
}: ApplicationHeaderProps) => {
  const title = titles[stepIndex]

  useEffect(() => {
    document.title = `${title} | Komitéopptak | Online`
    document.getElementById("page-scroll")?.scrollTo({ top: 0, behavior: "instant" })
    document.getElementById("application-step-title")?.focus({ preventScroll: true })
  }, [title])

  return (
    <>
      {(stepIndex > 0 || !shouldShowTimeline) && <Text className="text-xs text-muted-foreground">{periodName}</Text>}

      <header className={cn(styles.header, "sticky z-40 mb-2 flex flex-col gap-2 pb-2")}>
        {shouldShowTimeline && (
          <Timeline
            orientation="horizontal"
            role="list"
            aria-label="Søknadssteg"
            color="gray"
            className="min-w-0 grid-cols-6 overflow-x-visible"
          >
            {titles.map((stepTitle, index) => (
              <TimelineItem
                key={stepTitle}
                role="listitem"
                aria-current={index === stepIndex ? "step" : undefined}
                aria-label={stepTitle}
              >
                <TimelineDot className={cn("dark:bg-background", index === stepIndex && "border-foreground")} />
              </TimelineItem>
            ))}
          </Timeline>
        )}

        {(stepIndex > 0 || !shouldShowTimeline) && (
          <div key={title} className="flex flex-wrap items-center justify-between gap-3">
            <Title element="h1" size="md" id="application-step-title" tabIndex={-1} className="outline-none">
              {title}
            </Title>
            {children}
          </div>
        )}
      </header>
    </>
  )
}
