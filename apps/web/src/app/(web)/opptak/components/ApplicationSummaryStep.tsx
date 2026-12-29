import { useIsMobile } from "@/utils/use-is-mobile"
import type {
  CommitteeApplicationInterviewAvailability,
  CommitteeApplicationOpenPeriod,
} from "@dotkomonline/rpc/committee-application"
import { Button, Card, CardContent, Text, Title, cn } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils/text"
import { IconHandClick } from "@tabler/icons-react"
import type { PropsWithChildren } from "react"
import {
  formatInterviewAvailability,
  getAvailableInterviewHours,
  getInterviewWeeks,
  type InterviewDay,
} from "../interview-availability"
import { AvailableInterviewTime } from "./availability/AvailableInterviewTime"
import { MobileDayList } from "./availability/MobileInterviewDays"
import { WeekOverview } from "./availability/WeekOverview"
import { ApplicationGroupLogo } from "./groups/ApplicationGroupLogo"

export type ApplicationSummarySection =
  | "exclusiveGroups"
  | "additiveGroups"
  | "ranking"
  | "studyYear"
  | "aboutMe"
  | "availability"

interface ApplicationSummaryStepProps {
  selectedExclusiveGroups: CommitteeApplicationOpenPeriod["groups"]
  selectedAdditiveGroups: CommitteeApplicationOpenPeriod["groups"]
  studyYear: number | null
  aboutMe: string
  interviewDays: InterviewDay[]
  interviewAvailability: CommitteeApplicationInterviewAvailability[]
  introduction: string
  shouldShowEmptyGroupSections?: boolean
  onEditSection?: (section: ApplicationSummarySection) => void
}

export const ApplicationSummaryStep = ({
  selectedExclusiveGroups,
  selectedAdditiveGroups,
  studyYear,
  aboutMe,
  interviewDays,
  interviewAvailability,
  introduction,
  shouldShowEmptyGroupSections = false,
  onEditSection,
}: ApplicationSummaryStepProps) => {
  const isMobile = useIsMobile()
  const weeks = getInterviewWeeks(interviewDays)
  const canEditRanking = selectedExclusiveGroups.length > 1

  return (
    <div className="flex flex-col gap-5">
      <Text className="text-sm leading-relaxed text-muted-foreground">{introduction}</Text>
      {(shouldShowEmptyGroupSections || selectedExclusiveGroups.length > 0) && (
        <SummarySection
          title="Enten-eller-grupper"
          onEdit={onEditSection === undefined ? undefined : () => onEditSection("exclusiveGroups")}
        >
          <Text className="text-sm leading-relaxed text-muted-foreground">
            Du kan få tilbud om plass i hvilken som helst av disse gruppene, men bare bli tatt opp i én av dem.
          </Text>
          {selectedExclusiveGroups.length > 0 ? (
            <SummaryGroups groups={selectedExclusiveGroups} label="Valgte enten-eller-grupper" />
          ) : (
            <Text className="text-sm text-muted-foreground">Du har ikke valgt noen enten-eller-grupper.</Text>
          )}
        </SummarySection>
      )}
      {(shouldShowEmptyGroupSections || selectedAdditiveGroups.length > 0) && (
        <SummarySection
          title="Både-og-grupper"
          onEdit={onEditSection === undefined ? undefined : () => onEditSection("additiveGroups")}
        >
          <Text className="text-sm leading-relaxed text-muted-foreground">
            Du kan få tilbud om plass i flere av disse gruppene. Her er det ingen grense på én gruppe.
          </Text>
          {selectedAdditiveGroups.length > 0 ? (
            <SummaryGroups groups={selectedAdditiveGroups} label="Valgte både-og-grupper" />
          ) : (
            <Text className="text-sm text-muted-foreground">Du har ikke valgt noen både-og-grupper.</Text>
          )}
        </SummarySection>
      )}
      {canEditRanking && (
        <SummarySection
          title="Rekkefølge på grupper"
          onEdit={onEditSection === undefined ? undefined : () => onEditSection("ranking")}
        >
          <Text className="text-sm leading-relaxed text-muted-foreground">
            Rekkefølgen viser hvilke enten-eller-grupper du helst vil inn i.
          </Text>
          <SummaryGroups groups={selectedExclusiveGroups} label="Rangering av enten-eller-grupper" shouldShowRank />
        </SummarySection>
      )}
      <SummarySection
        title="Årstrinn"
        onEdit={onEditSection === undefined ? undefined : () => onEditSection("studyYear")}
      >
        <Text>{studyYear}. år</Text>
      </SummarySection>
      <SummarySection title="Om deg" onEdit={onEditSection === undefined ? undefined : () => onEditSection("aboutMe")}>
        <Text className="whitespace-pre-wrap break-words leading-relaxed">{aboutMe}</Text>
      </SummarySection>
      <SummarySection
        title="Tilgjengelighet for intervju"
        onEdit={onEditSection === undefined ? undefined : () => onEditSection("availability")}
      >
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
        <details className={cn(onEditSection !== undefined && "relative z-20")}>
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

const SummarySection = ({ title, onEdit, children }: PropsWithChildren<{ title: string; onEdit?: () => void }>) => {
  const content = (
    <CardContent className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <Title element="h2" size="sm">
          {title}
        </Title>
        {onEdit !== undefined && (
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <IconHandClick className="size-4" aria-hidden /> Trykk
          </span>
        )}
      </div>
      {children}
    </CardContent>
  )

  if (onEdit === undefined) {
    return <Card>{content}</Card>
  }

  return (
    <Card className="relative cursor-pointer hover:bg-blue-50/30 dark:hover:bg-stone-800/20">
      <Button
        type="button"
        variant="unstyled"
        onClick={onEdit}
        aria-label={`Rediger ${title}`}
        className="absolute inset-0 z-10 scroll-mb-28 rounded-xl transition-none enabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      {content}
    </Card>
  )
}

interface SummaryGroupsProps {
  groups: CommitteeApplicationOpenPeriod["groups"]
  label: string
  shouldShowRank?: boolean
}

const SummaryGroups = ({ groups, label, shouldShowRank = false }: SummaryGroupsProps) => (
  <ul aria-label={label} className="space-y-2">
    {groups.map((group, index) => (
      <li key={group.id} className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
        {shouldShowRank && (
          <Text element="span" className="w-4 shrink-0 text-sm tabular-nums text-muted-foreground" aria-hidden="true">
            {index + 1}.
          </Text>
        )}
        <ApplicationGroupLogo group={group} />
        <Text size="sm" className="min-w-0 break-words font-medium">
          {group.name}
        </Text>
      </li>
    ))}
  </ul>
)
