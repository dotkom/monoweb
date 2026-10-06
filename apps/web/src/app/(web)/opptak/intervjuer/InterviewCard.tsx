import { InterviewDetails } from "@/components/InterviewDetails"
import { getMapLocation } from "@/utils/mazemap"
import type { CommitteeApplicationApplicantView } from "@dotkomonline/rpc/committee-application"
import { Text, Title, cn } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils/text"
import { differenceInCalendarDays, differenceInMinutes, format, isSameYear } from "date-fns"
import { nb } from "date-fns/locale"
import Link from "next/link"
import { ApplicationGroupLogo } from "../components/groups/ApplicationGroupLogo"
import { InterviewActions } from "./InterviewActions"

type ApplicantGroup = CommitteeApplicationApplicantView["groups"][number]
export type ScheduledInterview = NonNullable<ApplicantGroup["interview"]> & {
  group: Pick<ApplicantGroup, "name" | "imageUrl" | "pageUrl">
}

const formatInterviewDate = (date: Date, currentTime: Date) => {
  const daysUntilInterview = differenceInCalendarDays(date, currentTime)

  if (daysUntilInterview === 0) {
    return "I dag"
  }

  if (daysUntilInterview === 1) {
    return "I morgen"
  }

  const dateFormat = isSameYear(date, currentTime) ? "d. MMM" : "d. MMM yyyy"

  return format(date, dateFormat, { locale: nb })
}

interface InterviewDayHeadingProps {
  date: Date
  currentTime: Date
}

export const InterviewDayHeading = ({ date, currentTime }: InterviewDayHeadingProps) => (
  <Text element="h2" className="text-base">
    <time
      dateTime={format(date, "yyyy-MM-dd")}
      className="flex flex-wrap items-baseline gap-x-3 md:flex-col md:items-end"
    >
      {formatInterviewDate(date, currentTime)}
      <Text element="span" size="sm" className="font-normal text-muted-foreground">
        {capitalizeFirstLetter(format(date, "EEEE", { locale: nb }))}
      </Text>
    </time>
  </Text>
)

interface InterviewCardProps {
  interview: ScheduledInterview
  currentTime: Date
  isNextInterviewDay: boolean
}

export const InterviewCard = ({ interview, currentTime, isNextInterviewDay }: InterviewCardProps) => {
  const { startsAt, endsAt, group, locationName } = interview
  const isCompleted = endsAt <= currentTime
  const isFeatured = isNextInterviewDay && !isCompleted
  const isOngoing = !isCompleted && startsAt <= currentTime

  const directions = getMapLocation(interview.locationUrl)
  const durationMinutes = differenceInMinutes(endsAt, startsAt)

  const time = (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <time dateTime={startsAt.toISOString()}>{format(startsAt, "HH:mm")}</time>
      <Text element="time" dateTime={`PT${durationMinutes}M`} size="sm" className="text-muted-foreground">
        {durationMinutes} min
      </Text>
      {isOngoing && (
        <Text element="span" size="sm" className="text-green-700 dark:text-green-400">
          Pågår
        </Text>
      )}
    </div>
  )

  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-3 sm:rounded-2xl sm:border-2 sm:border-gray-100 sm:p-2 sm:dark:border-stone-800 sm:dark:bg-stone-800",
        isCompleted && "text-muted-foreground"
      )}
    >
      <div className="@container flex items-center justify-between gap-2 sm:pt-1 sm:pr-2 sm:pl-3">
        <Link
          href={group.pageUrl}
          aria-label={group.name}
          className="flex min-w-0 items-center gap-3 underline-offset-4 hover:underline"
        >
          <ApplicationGroupLogo group={group} />
          <Title element="h3" className="wrap-anywhere text-lg font-medium">
            {group.name}
          </Title>
        </Link>
        {!isFeatured && !isCompleted && (
          <InterviewActions interview={interview} directionsUrl={directions?.directionsUrl} />
        )}
      </div>

      <InterviewDetails time={time} locationName={locationName} room={isFeatured ? (directions?.room ?? null) : null} />

      {isFeatured && <InterviewActions interview={interview} directionsUrl={directions?.directionsUrl} isFeatured />}
    </section>
  )
}
