"use client"

import { DateTooltip } from "@admin/components/DateTooltip"
import { CopyButton } from "@admin/components/ResourceDetailLayout/ResourceDetailLayout"
import { tz } from "@date-fns/tz"
import { COMMITTEE_APPLICATION_TIME_ZONE } from "@dotkomonline/rpc/committee-application"
import { Text } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils/text"
import { IconMapPin } from "@tabler/icons-react"
import { formatDate } from "date-fns"
import { nb } from "date-fns/locale"
import type { ReactNode } from "react"

export const INTERVIEW_DATE_OPTIONS = {
  locale: nb,
  in: tz(COMMITTEE_APPLICATION_TIME_ZONE),
}

export type ApplicantInterview = {
  startsAt: Date
  endsAt: Date
  locationName: string
  locationUrl: string | null
}

type Interval = { startsAt: Date; endsAt: Date }

export const formatInterval = ({ startsAt, endsAt }: Interval) => {
  const start = formatDate(startsAt, "EEEE d. MMM 'kl.' HH:mm", INTERVIEW_DATE_OPTIONS)
  const end = formatDate(endsAt, "HH:mm", INTERVIEW_DATE_OPTIONS)

  return `${capitalizeFirstLetter(start)}-${end}`
}

export const EmptyCell = ({ children }: { children: ReactNode }) => (
  <Text className="text-sm italic text-muted-foreground">{children}</Text>
)

export const NumberCell = ({ children }: { children: ReactNode }) => (
  <Text className="text-sm tabular-nums">{children}</Text>
)

export const TextCell = ({ value, emptyLabel }: { value: string | null; emptyLabel: string }) =>
  value ? <Text className="text-sm">{value}</Text> : <EmptyCell>{emptyLabel}</EmptyCell>

export const DateCell = ({ date, emptyLabel }: { date: Date | null; emptyLabel: string }) =>
  date === null ? <EmptyCell>{emptyLabel}</EmptyCell> : <DateTooltip date={date} />

export const DurationCell = ({ minutes }: { minutes: number }) => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60

  return (
    <NumberCell>
      {[hours > 0 && `${hours}t`, (rest > 0 || hours === 0) && `${rest}min`].filter(Boolean).join(" ")}
    </NumberCell>
  )
}

export const InterviewLocation = ({ interview }: { interview?: ApplicantInterview | null }) =>
  interview ? (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <Text element="span" className="flex min-w-0 items-center gap-1.5 wrap-anywhere">
        <IconMapPin className="size-3.5 shrink-0 opacity-45" stroke={2} />
        {interview.locationName}
      </Text>
      {interview.locationUrl !== null && <CopyButton value={interview.locationUrl} label="Kopier link" compact />}
    </div>
  ) : (
    <EmptyCell>Ingen rom</EmptyCell>
  )
