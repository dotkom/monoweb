import { AddToCalendarButton } from "@/app/arrangementer/components/AddToCalendarButton"
import { createGoogleCalendarLink } from "@/app/arrangementer/components/TimeLocationBox/utils"
import { env } from "@/env"
import { Button, cn } from "@dotkomonline/ui"
import { createIcsBody, slugify } from "@dotkomonline/utils"
import { IconMapPin } from "@tabler/icons-react"
import type { ScheduledInterview } from "./InterviewCard"

interface InterviewActionsProps {
  interview: ScheduledInterview
  directionsUrl?: string
  isFeatured?: boolean
}

export const InterviewActions = ({ interview, directionsUrl, isFeatured = false }: InterviewActionsProps) => {
  const title = `Intervju med ${interview.group.name}`
  const interviewsUrl = new URL("/opptak/intervjuer", env.NEXT_PUBLIC_ORIGIN).href
  const description =
    directionsUrl === undefined ? interviewsUrl : `Veibeskrivelse: ${directionsUrl}\n\n${interviewsUrl}`
  const details = {
    start: interview.startsAt,
    end: interview.endsAt,
    location: interview.locationName === "" ? undefined : interview.locationName,
    description,
  }

  const googleCalendarUrl = createGoogleCalendarLink({
    ...details,
    title,
  })
  const icsBody = createIcsBody({
    ...details,
    id: `interview-${interview.id}@online.ntnu.no`,
    summary: title,
    url: interviewsUrl,
  })

  const directionsLabel = `Veibeskrivelse til intervju med ${interview.group.name}`
  const buttonClassName = isFeatured ? "h-12 rounded-xl px-2" : "h-11 min-w-11 px-2 text-muted-foreground"
  const labelClassName = isFeatured ? undefined : "hidden @min-[34rem]:inline"

  return (
    <div className={isFeatured ? "@container grid grid-flow-col auto-cols-fr gap-2" : "flex shrink-0 gap-1"}>
      {directionsUrl !== undefined && (
        <Button
          element="a"
          href={directionsUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={directionsLabel}
          title={directionsLabel}
          variant={isFeatured ? "default" : "ghost"}
          className={buttonClassName}
        >
          <IconMapPin aria-hidden className={cn("size-5", isFeatured && "hidden @min-[17rem]:block")} />
          <span className={labelClassName}>Veibeskrivelse</span>
        </Button>
      )}

      <AddToCalendarButton
        googleCalendarUrl={googleCalendarUrl}
        icsBody={icsBody}
        icsFilename={`${slugify(title)}.ics`}
        ariaLabel={`Legg intervju med ${interview.group.name} i kalender`}
        label={<span className={labelClassName}>Kalender</span>}
        variant={isFeatured ? "outline" : "ghost"}
        size="default"
        className={buttonClassName}
      />
    </div>
  )
}
