import { MazemapEmbed } from "@/components/MazemapEmbed"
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
  className?: string
}

export const InterviewCard = ({ interview, currentTime, isNextInterviewDay, className }: InterviewCardProps) => {
  const { startsAt, endsAt, group, locationName } = interview
  const isCompleted = endsAt <= currentTime
  const isFeatured = isNextInterviewDay && !isCompleted
  const isOngoing = !isCompleted && startsAt <= currentTime

  const directions = getMapLocation(interview.locationUrl)
  const mapRoom = isFeatured ? directions?.room : null
  const location = locationName === "" ? "Møtested kommer" : locationName
  const locationId = `interview-location-${interview.id}`
  const durationMinutes = differenceInMinutes(endsAt, startsAt)

  const time = (
    <div className={cn("flex items-baseline gap-x-2", !isFeatured && "sm:flex-col")}>
      <Text element="time" dateTime={startsAt.toISOString()} className="font-medium text-base">
        {isOngoing ? "Pågår" : format(startsAt, "HH:mm")}
      </Text>

      <Text
        element="time"
        dateTime={`PT${durationMinutes}M`}
        className={cn("text-muted-foreground", isFeatured ? "text-base" : "text-sm")}
      >
        {durationMinutes} min
      </Text>
    </div>
  )

  const committee = (
    <Link
      href={group.pageUrl}
      aria-label={group.name}
      aria-describedby={mapRoom == null ? locationId : undefined}
      className="group/committee flex min-w-0 items-center gap-2"
    >
      <ApplicationGroupLogo group={group} className={cn(isFeatured && "size-10")} />
      <div className="min-w-0 wrap-break-word">
        <Title
          element="h3"
          className={cn(
            "underline-offset-4 group-hover/committee:underline",
            isFeatured ? "text-lg font-medium" : "text-base font-medium"
          )}
        >
          {group.name}
        </Title>
        {mapRoom == null && (
          <Text id={locationId} size="sm" className="text-muted-foreground">
            {location}
          </Text>
        )}
      </div>
    </Link>
  )

  if (isFeatured) {
    return (
      <section className={cn("flex min-w-0 flex-col gap-2", className)}>
        {time}

        <div className="grid gap-2 rounded-2xl bg-blue-50 p-2 sm:auto-cols-fr sm:grid-flow-col dark:bg-blue-950/40">
          <div className="flex min-w-0 flex-col gap-2 justify-between">
            <div className="px-3 pt-3">{committee}</div>

            <InterviewActions interview={interview} directionsUrl={directions?.directionsUrl} isFeatured />
          </div>

          {mapRoom != null && <MazemapEmbed room={mapRoom} roomName={location} />}
        </div>
      </section>
    )
  }

  return (
    <div
      className={cn(
        "grid items-center gap-x-5 gap-y-2 rounded-xl border px-3 py-2.5 sm:grid-cols-[4rem_minmax(0,1fr)_auto] sm:px-4 md:first:-mt-2.5",
        isCompleted && "text-muted-foreground",
        className
      )}
    >
      {time}
      {committee}
      {!isCompleted && <InterviewActions interview={interview} directionsUrl={directions?.directionsUrl} />}
    </div>
  )
}
