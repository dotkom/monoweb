import {
  isInterviewAvailabilityValid,
  type CommitteeApplicationInterviewAvailability as Interval,
  type CommitteeApplicationOpenPeriod,
} from "@dotkomonline/rpc/committee-application"
import { Text } from "@dotkomonline/ui"
import {
  getAvailableInterviewHours,
  getLocalInterviewDays,
  mergeInterviewAvailability,
  subtractInterviewIntervals,
} from "../../interview-availability"
import { AvailableInterviewTime } from "./AvailableInterviewTime"
import { InterviewCalendar } from "./InterviewCalendar"
import { IconHandClick } from "@tabler/icons-react"

interface InterviewAvailabilityStepProps {
  applicationPeriod: CommitteeApplicationOpenPeriod
  interviewWindows: Interval[]
  availability: Interval[]
  unavailability: Interval[]
  onUnavailabilityChange: (unavailability: Interval[]) => void
}

export const InterviewAvailabilityStep = ({
  applicationPeriod,
  interviewWindows,
  availability,
  unavailability,
  onUnavailabilityChange,
}: InterviewAvailabilityStepProps) => {
  if (interviewWindows.length === 0) {
    return (
      <Text role="status" className="rounded-2xl bg-muted/40 p-5">
        Det er ikke lagt inn intervjutider for dette opptaket ennå. Ta kontakt med arrangørene før du sender søknaden.
      </Text>
    )
  }

  const days = getLocalInterviewDays(interviewWindows, unavailability)

  const getError = (interval: Interval) => {
    if (!isInterviewAvailabilityValid(interval, applicationPeriod)) {
      return "Velg et tidsrom innenfor én dag i intervjuperioden, med slutt etter start."
    }

    const outsideWindows = subtractInterviewIntervals([interval], interviewWindows)

    if (outsideWindows.length > 0) {
      return "Velg et tidsrom innenfor de oppsatte intervjutidene."
    }

    return null
  }

  const changeUnavailability = (previous: Interval | null, next: Interval | null) => {
    const remaining = previous === null ? unavailability : subtractInterviewIntervals(unavailability, [previous])

    onUnavailabilityChange(next === null ? remaining : mergeInterviewAvailability(remaining, next))
  }

  return (
    <div className="flex flex-col gap-5">
      <Text className="text-sm text-muted-foreground">Marker når du ikke kan møte til intervju.</Text>
      <AvailableInterviewTime hours={getAvailableInterviewHours(availability)} />
      <InterviewCalendar days={days} getError={getError} onChange={changeUnavailability} />
    </div>
  )
}
