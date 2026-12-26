import { Text } from "@dotkomonline/ui"
import { AboutMeField, StudyYearField } from "./ApplicationDetailsFields"

interface ApplicationDetailsStepProps {
  studyYear: number | null
  aboutMe: string
  onStudyYearChange: (year: number) => void
  onAboutMeChange: (value: string) => void
}

export const ApplicationDetailsStep = ({
  studyYear,
  aboutMe,
  onStudyYearChange,
  onAboutMeChange,
}: ApplicationDetailsStepProps) => {
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-8">
      <Text className="text-sm leading-relaxed text-muted-foreground">
        Fortell litt om hvem du er, hva du liker å gjøre og hva du er god på.
      </Text>
      <StudyYearField studyYear={studyYear} onStudyYearChange={onStudyYearChange} />
      <AboutMeField aboutMe={aboutMe} onAboutMeChange={onAboutMeChange} />
    </div>
  )
}
