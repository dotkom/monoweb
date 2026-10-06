"use client"

import type { SidequestView } from "@dotkomonline/rpc/sidequest"
import { Text, cn } from "@dotkomonline/ui"
import { formatDate, isFuture, isThisYear } from "date-fns"
import { nb } from "date-fns/locale"

interface Props {
  sidequest: Pick<SidequestView, "registerEnd" | "deregisterDeadline">
}

export const SidequestRegistrationDateInfo = ({ sidequest }: Props) => {
  const { registerEnd, deregisterDeadline } = sidequest

  if (registerEnd === null && deregisterDeadline === null) {
    return null
  }

  const isRegisterDeadlinePast = registerEnd !== null && !isFuture(registerEnd)
  const isDeregisterDeadlinePast = deregisterDeadline !== null && !isFuture(deregisterDeadline)

  return (
    <div className="flex w-fit flex-wrap gap-x-8 gap-y-2">
      {deregisterDeadline !== null && (
        <DeadlineRow label="Avmeldingsfrist" date={deregisterDeadline} isPastDeadline={isDeregisterDeadlinePast} />
      )}
      {registerEnd !== null && (
        <DeadlineRow
          label={isRegisterDeadlinePast ? "Påmeldingsfrist utløpt" : "Påmeldingsfrist"}
          date={registerEnd}
          isPastDeadline={isRegisterDeadlinePast}
        />
      )}
    </div>
  )
}

function DeadlineRow({ label, date, isPastDeadline }: { label: string; date: Date; isPastDeadline: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Text size="sm" className={cn("text-muted-foreground", isPastDeadline && "text-gray-500 dark:text-stone-500")}>
        {label}
      </Text>
      <Text size="sm" className={cn(isPastDeadline && "text-muted-foreground")}>
        {formatDeadline(date)}
      </Text>
    </div>
  )
}

function formatDeadline(date: Date) {
  const datePattern = isThisYear(date) ? "d. MMM" : "dd.MM.yyyy"

  return `${formatDate(date, datePattern, { locale: nb })} kl. ${formatDate(date, "HH:mm", { locale: nb })}`
}
