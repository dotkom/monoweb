import { Text, Title } from "@dotkomonline/ui"
import { IconUsers, IconPencil, IconCalendar } from "@tabler/icons-react"
import { ApplicationBanner } from "./ApplicationBanner"

const APPLICATION_STEPS = [
  {
    icon: IconUsers,
    title: "Finn gruppene som passer deg",
    description: "Les om komiteene og velg de du er nysgjerrig på.",
  },
  {
    icon: IconPencil,
    title: "Fortell litt om deg selv",
    description: "Skriv om interessene dine og hvem du er.",
  },
  {
    icon: IconCalendar,
    title: "Velg tider og se over søknaden",
    description: "Marker når du ikke kan komme på intervju.",
  },
]

export const ApplicationInformationStep = () => {
  return (
    <div className="flex flex-col gap-8">
      <ApplicationBanner className="-mx-3">
        <div className="w-3/5 p-5 sm:p-6">
          <Title
            element="h1"
            size="lg"
            id="application-step-title"
            tabIndex={-1}
            className="mb-3 text-blue-700 outline-none dark:text-blue-200"
          >
            Nysgjerrig på komitélivet i Online?
          </Title>

          <Text className="max-w-prose text-sm leading-relaxed text-slate-700 dark:text-blue-100/80">
            Vil du skape noe sammen med andre, prøve noe nytt eller bli bedre kjent med folk i Online? Utforsk gruppene
            og fortell oss hva du har lyst til å være med på.
          </Text>
        </div>
      </ApplicationBanner>

      <section aria-labelledby="application-introduction-steps" className="flex flex-col gap-4">
        <Title element="h2" size="sm" id="application-introduction-steps">
          Slik søker du
        </Title>

        <ol className="flex flex-col gap-4">
          {APPLICATION_STEPS.map(({ icon: Icon, title, description }) => (
            <li key={title} className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted">
                <Icon className="size-5" aria-hidden />
              </span>
              <div>
                <Text className="font-medium">{title}</Text>
                <Text size="sm" className="mt-1 text-muted-foreground">
                  {description}
                </Text>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <Text className="text-sm text-muted-foreground">
        Du kan gå tilbake og endre valgene dine underveis og etterpå.
      </Text>
    </div>
  )
}
