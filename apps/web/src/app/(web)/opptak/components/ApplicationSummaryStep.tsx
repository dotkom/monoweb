import { useIsMobile } from "@/utils/use-is-mobile"
import type {
  CommitteeApplicationOpenPeriod,
  CommitteeApplicationInterviewAvailability,
} from "@dotkomonline/rpc/committee-application"
import { Card, CardContent, Text, Title } from "@dotkomonline/ui"
import type { PropsWithChildren } from "react"
import { ApplicationGroupLogo } from "./groups/ApplicationGroupLogo"
import { AvailableInterviewTime } from "./availability/AvailableInterviewTime"
import { MobileDayList } from "./availability/MobileInterviewDays"
import { WeekOverview } from "./availability/WeekOverview"
import {
  getAvailableInterviewHours,
  formatInterviewAvailability,
  getInterviewWeeks,
  type InterviewDay,
} from "../interview-availability"
import { capitalizeFirstLetter } from "@dotkomonline/utils/text"

interface ApplicationSummaryStepProps {
  selectedExclusiveGroups: CommitteeApplicationOpenPeriod["groups"]
  selectedAdditiveGroups: CommitteeApplicationOpenPeriod["groups"]
  studyYear: number | null
  aboutMe: string
  interviewDays: InterviewDay[]
  interviewAvailability: CommitteeApplicationInterviewAvailability[]
}

export const ApplicationSummaryStep = ({
  selectedExclusiveGroups,
  selectedAdditiveGroups,
  studyYear,
  aboutMe,
  interviewDays,
  interviewAvailability,
}: ApplicationSummaryStepProps) => {
  const isMobile = useIsMobile()
  const weeks = getInterviewWeeks(interviewDays)

  return (
    <div className="flex flex-col gap-5">
      <Text className="text-sm leading-relaxed text-muted-foreground">
        Se over valgene dine før du sender inn. Du kan gå tilbake hvis du vil endre noe.
      </Text>
      {selectedExclusiveGroups.length > 0 && (
        <SummarySection title="Enten-eller-grupper">
          <Text className="text-sm leading-relaxed text-muted-foreground">
            Du kan få tilbud om plass i hvilken som helst av disse gruppene, men bare bli tatt opp i én av dem.
          </Text>
          <SummaryGroups groups={selectedExclusiveGroups} label="Valgte enten-eller-grupper" />
        </SummarySection>
      )}
      {selectedAdditiveGroups.length > 0 && (
        <SummarySection title="Både-og-grupper">
          <Text className="text-sm leading-relaxed text-muted-foreground">
            Du kan få tilbud om plass i flere av disse gruppene. Her er det ingen grense på én gruppe.
          </Text>
          <SummaryGroups groups={selectedAdditiveGroups} label="Valgte både-og-grupper" />
        </SummarySection>
      )}
      <SummarySection title="Årstrinn">
        <Text>{studyYear}. år</Text>
      </SummarySection>
      <SummarySection title="Om deg">
        <Text className="whitespace-pre-wrap break-words leading-relaxed">{aboutMe}</Text>
      </SummarySection>
      <SummarySection title="Tilgjengelighet for intervju">
        <AvailableInterviewTime hours={getAvailableInterviewHours(interviewAvailability)} />
        {isMobile ? (
          <MobileDayList days={interviewDays} />
        ) : (
          <>
            <Text className="text-sm text-muted-foreground">
              Grønt viser når du kan møte. De stripete feltene viser når du ikke kan.
            </Text>
            {weeks.map((week) => (
              <WeekOverview key={week[0].date.getTime()} days={week} />
            ))}
          </>
        )}
        <details>
          <summary className="cursor-pointer text-sm font-medium">Tidene du kan møte</summary>
          <ul className="mt-3 space-y-2">
            {interviewAvailability.map((availability) => (
              <Text
                element="li"
                key={availability.startsAt.toISOString()}
                className="rounded-xl bg-muted/50 px-3 py-2.5 text-sm tabular-nums"
              >
                {capitalizeFirstLetter(formatInterviewAvailability(availability))}
              </Text>
            ))}
          </ul>
        </details>
      </SummarySection>
    </div>
  )
}

const SummarySection = ({ title, children }: PropsWithChildren<{ title: string }>) => (
  <Card>
    <CardContent className="flex flex-col gap-3">
      <Title element="h2" size="sm">
        {title}
      </Title>
      {children}
    </CardContent>
  </Card>
)

interface SummaryGroupsProps {
  groups: CommitteeApplicationOpenPeriod["groups"]
  label: string
}

const SummaryGroups = ({ groups, label }: SummaryGroupsProps) => (
  <ul aria-label={label} className="space-y-2">
    {groups.map((group) => (
      <li key={group.id} className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
        <ApplicationGroupLogo group={group} />
        <Text size="sm" className="min-w-0 break-words font-medium">
          {group.name}
        </Text>
      </li>
    ))}
  </ul>
)
