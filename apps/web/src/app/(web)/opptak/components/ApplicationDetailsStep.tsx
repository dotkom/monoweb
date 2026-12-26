import { FieldLegend, FieldSet, Text, Textarea, Title, ToggleGroup, ToggleGroupItem, cn } from "@dotkomonline/ui"
import { IconBulb } from "@tabler/icons-react"

export const STUDY_YEARS = [1, 2, 3, 4, 5]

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
    <div className="flex flex-col gap-8 min-w-0 max-w-full">
      <Text className="text-sm leading-relaxed text-muted-foreground">
        Fortell litt om hvem du er, hva du liker å gjøre og hva du er god på.
      </Text>
      <FieldSet>
        <FieldLegend id="study-year-label">Hvilket år går du på?</FieldLegend>
        <ToggleGroup
          aria-labelledby="study-year-label"
          variant="outline"
          color="blue"
          spacing={2}
          className="grid w-full grid-cols-5"
          multiple={false}
          value={studyYear === null ? [] : [String(studyYear)]}
          onValueChange={(values) => {
            const value = values.at(0)

            if (value !== undefined) {
              onStudyYearChange(Number(value))
            }
          }}
        >
          {STUDY_YEARS.map((year) => (
            <ToggleGroupItem
              key={year}
              type="button"
              value={String(year)}
              aria-label={`${year}. år`}
              className="h-16 min-w-0 rounded-xl px-1 text-base sm:h-20 sm:text-lg"
            >
              {year}. år
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FieldSet>

      <FieldSet className="min-w-0 max-w-full">
        <FieldLegend>
          <label htmlFor="about-me">Skriv kort om deg selv</label>
        </FieldLegend>
        <Text id="application-writing-note" size="sm" className="text-muted-foreground">
          Teksten deles med alle gruppene du har valgt. Unngå sensitive opplysninger.
        </Text>

        <aside
          className={cn(
            "grid grid-cols-[auto_1fr] items-center gap-2 rounded-lg bg-blue-100 p-4 dark:bg-sky-900/75",
            "bg-linear-to-t from-white/50 via-white/30 to-transparent dark:from-white/10 dark:via-white/3"
          )}
        >
          <IconBulb aria-hidden className="size-5 text-blue-700 dark:text-blue-300" />
          <Title element="h2" className="text-base">
            Usikker på hva du skal skrive?
          </Title>
          <ul className="col-start-2 list-disc space-y-1 text-sm text-gray-600 dark:text-stone-300">
            <li>Hva liker du å gjøre i fritiden din?</li>
            <li>Hva er du god på?</li>
            <li>Hvordan vil du beskrive deg selv som person?</li>
          </ul>
        </aside>

        <Textarea
          id="about-me"
          name="aboutMe"
          aria-describedby="application-writing-note"
          placeholder="Jeg er en person som ..."
          className="min-h-56 min-w-0 max-w-full rounded-xl p-4 text-base leading-relaxed"
          value={aboutMe}
          onChange={(event) => onAboutMeChange(event.target.value)}
          rows={7}
          required
        />
      </FieldSet>
    </div>
  )
}
