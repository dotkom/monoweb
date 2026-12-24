"use client"

import type { CommitteeApplicationApplicantView } from "@dotkomonline/rpc/committee-application"
import {
  Button,
  Text,
  Timeline,
  TimelineContent,
  TimelineDot,
  TimelineItem,
  TimelineSideLabel,
  Title,
  cn,
  groupTimelineEntries,
} from "@dotkomonline/ui"
import { IconPencil } from "@tabler/icons-react"
import { format } from "date-fns"
import { nb } from "date-fns/locale"
import Link from "next/link"
import { useEffect, useState } from "react"
import { ApplicationGroupLogo } from "../components/groups/ApplicationGroupLogo"
import { InterviewCard, InterviewDayHeading } from "./InterviewCard"

const REFRESH_INTERVAL_MS = 30_000

interface ApplicationStatusProps {
  application: CommitteeApplicationApplicantView
}

export const ApplicationStatus = ({ application }: ApplicationStatusProps) => {
  const [currentTime, setCurrentTime] = useState<Date | null>(null)

  useEffect(() => {
    const refresh = () => setCurrentTime(new Date())
    refresh()
    const interval = window.setInterval(refresh, REFRESH_INTERVAL_MS)

    return () => window.clearInterval(interval)
  }, [])

  if (currentTime === null) {
    return <Text role="status">Laster søknaden din…</Text>
  }

  const interviews = application.groups.flatMap((group) => {
    if (group.interview === null) {
      return []
    }

    return [
      {
        ...group.interview,
        date: group.interview.startsAt,
        group,
      },
    ]
  })

  const days = groupTimelineEntries(interviews).map((day) => ({
    ...day,
    isCompleted: day.entries.every((interview) => interview.endsAt <= currentTime),
  }))
  const upcomingDays = days.filter((day) => !day.isCompleted)
  const completedDays = days.filter((day) => day.isCompleted).reverse()
  const orderedDays = [...upcomingDays, ...completedDays]
  const nextDay = upcomingDays[0]

  const waitingGroups = application.groups.filter((group) => group.interview === null)
  const isPublished = application.interviewsPublishedAt !== null
  const canEdit = !isPublished && application.applicationsCloseAt > currentTime

  return (
    <div className={cn("mx-auto flex w-full max-w-2xl flex-col gap-8", orderedDays.length > 0 && "md:max-w-4xl")}>
      <header className="flex flex-col gap-2">
        <Text className="text-xs text-muted-foreground">{application.applicationPeriodName}</Text>
        <Title element="h1" size="md">
          Dine intervjuer
        </Title>
      </header>

      {nextDay === undefined && (
        <InterviewNotice isPublished={isPublished} hasCompletedInterviews={completedDays.length > 0} />
      )}

      {orderedDays.length > 0 && (
        <Timeline role="list" color="gray" bleedHorizontal="start" showRailStubs={false}>
          {orderedDays.map((day) => {
            const heading = <InterviewDayHeading date={day.entries[0].date} currentTime={currentTime} />

            return (
              <TimelineItem key={day.key} role="listitem">
                <TimelineSideLabel className="hidden pt-0 pr-4 pl-1.5 text-foreground md:block">
                  {heading}
                </TimelineSideLabel>
                <TimelineDot offset={2} className="bg-background" />
                <TimelineContent className="flex flex-col gap-3 pb-8 sm:pl-4">
                  <div className="md:hidden">{heading}</div>
                  <div className="flex flex-col gap-6 sm:gap-2">
                    {day.entries.map((interview) => (
                      <InterviewCard
                        key={interview.id}
                        interview={interview}
                        currentTime={currentTime}
                        isNextInterviewDay={day.key === nextDay?.key}
                      />
                    ))}
                  </div>
                </TimelineContent>
              </TimelineItem>
            )
          })}
        </Timeline>
      )}

      {waitingGroups.length > 0 && (
        <section
          aria-labelledby="waiting-groups-title"
          className="flex flex-col gap-4 sm:rounded-2xl sm:border-2 sm:border-gray-100 sm:p-2 sm:dark:border-stone-800 sm:dark:bg-stone-800"
        >
          <div className="flex flex-col gap-1 sm:px-3 sm:pt-2">
            <Title element="h2" size="sm" id="waiting-groups-title">
              {isPublished ? "Komiteer uten avtalt intervjutid" : "Venter på intervjutid"}
            </Title>
            {isPublished && <Text className="text-muted-foreground">Komiteene tar kontakt for å avtale tid.</Text>}
          </div>

          <ul className="grid gap-2 sm:grid-cols-2">
            {waitingGroups.map((group) => (
              <li key={group.id} className="min-w-0">
                <Link
                  href={group.pageUrl}
                  aria-label={group.name}
                  className="flex items-center gap-3 rounded-xl bg-gray-100 px-3 py-2.5 underline-offset-4 hover:underline dark:bg-stone-700"
                >
                  <ApplicationGroupLogo group={group} />
                  <Text size="sm" className="min-w-0 wrap-anywhere font-medium">
                    {group.name}
                  </Text>
                </Link>
              </li>
            ))}
          </ul>

          {canEdit && <EditApplication deadline={application.applicationsCloseAt} />}
        </section>
      )}
    </div>
  )
}

const EditApplication = ({ deadline }: { deadline: Date }) => (
  <div className="flex flex-col gap-3">
    <Text size="sm" className="leading-relaxed text-muted-foreground sm:px-3">
      Du kan endre svar, komiteer og tilgjengelighet frem til{" "}
      <time dateTime={deadline.toISOString()} className="font-medium text-foreground">
        {format(deadline, "d. MMM yyyy 'kl.' HH:mm", { locale: nb })}
      </time>
      .
    </Text>
    <Button element={Link} href="/opptak/rediger" variant="default" size="xl" className="h-16 rounded-xl">
      <IconPencil aria-hidden className="size-5" />
      Rediger søknaden din
    </Button>
  </div>
)

interface InterviewNoticeProps {
  isPublished: boolean
  hasCompletedInterviews: boolean
}

const InterviewNotice = ({ isPublished, hasCompletedInterviews }: InterviewNoticeProps) => {
  let title = "Søknaden din er sendt inn"
  let message = "Takk for at du vil bli med! Tid og sted vises her så snart intervjuene er klare."

  if (hasCompletedInterviews) {
    title = "Ingen flere planlagte intervjuer"
    message = "Du finner tidligere intervjutider nedenfor."
  } else if (isPublished) {
    title = "Ingen intervjutider er satt opp"
    message = "Vi har mottatt søknaden din. Du trenger ikke å gjøre noe nå."
  }

  return (
    <div className="flex flex-col gap-1">
      <Title element="h2" size="sm">
        {title}
      </Title>
      <Text className="text-muted-foreground">{message}</Text>
    </div>
  )
}
