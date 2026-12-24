import { useCopyToClipboard } from "@/utils/use-copy-to-clipboard"
import { notifyFail } from "@admin/lib/notifications"
import type { PublishedGroupMatching } from "@dotkomonline/rpc/committee-application"
import { TextLink, Title } from "@dotkomonline/ui"
import { IconAlertTriangleFilled, IconCheck, IconMail, IconPhone } from "@tabler/icons-react"
import { useParams } from "next/navigation"
import { useApplicationContext } from "../../../provider"
import { AssignInterview } from "../../../../components/AssignInterview"

type UnmatchedApplicantsProps = {
  onAssigned: (startsAt: Date) => void
  applicants: PublishedGroupMatching["unmatchedApplicants"]
}

export function UnmatchedApplicants({ applicants, onAssigned }: UnmatchedApplicantsProps) {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()

  const { application } = useApplicationContext()

  if (applicants.length === 0) {
    return null
  }

  return (
    <section className="@container flex min-w-0 flex-col gap-2 rounded-xl bg-red-500/7 p-2 dark:bg-red-900/25">
      <Title element="h3" className="flex items-center gap-2 text-base text-red-900 dark:text-red-200">
        <IconAlertTriangleFilled className="size-5 shrink-0 text-red-700 dark:text-red-400" />
        {applicants.length} {applicants.length === 1 ? "søker" : "søkere"} uten intervju
      </Title>

      <ul className="grid grid-cols-[minmax(0,1fr)_max-content_2.5rem] gap-2 @md:grid-cols-[fit-content(min(38%,16rem))_max-content_minmax(0,1fr)] @md:gap-x-4 @2xl:grid-cols-[fit-content(30%)_max-content_minmax(0,1fr)_max-content]">
        {applicants.map((applicant) => (
          <li
            key={applicant.applicationId}
            className="col-span-full grid min-w-0 grid-cols-subgrid items-center justify-items-start rounded-lg bg-white/75 px-2 py-1.5 @md:px-3 dark:bg-red-400/10"
          >
            <TextLink
              href={`/admin/opptak/${id}/sokere/${groupId}/${applicant.applicationId}`}
              title={applicant.name}
              className="max-w-full truncate font-medium"
            >
              {applicant.name}
            </TextLink>
            {applicant.phone !== null && (
              <a
                className="col-start-2 flex min-h-8 items-center gap-2 text-sm whitespace-nowrap tabular-nums hover:underline"
                href={`tel:${applicant.phone}`}
              >
                <IconPhone className="hidden size-4 shrink-0 @2xs:block" />
                {applicant.phone}
              </a>
            )}
            {applicant.email !== null && <CopyEmailButton email={applicant.email} />}
            {applicant.email === null && applicant.phone === null && (
              <span className="col-span-2 max-w-full truncate text-sm italic">Mangler kontaktinformasjon</span>
            )}
            {application.interviewsPublishedAt !== null && (
              <div className="col-span-full mt-1 @2xl:col-span-1 @2xl:col-start-4 @2xl:mt-0">
                <AssignInterview
                  groupSelectionId={applicant.groupSelectionId}
                  name={applicant.name}
                  onAssigned={onAssigned}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function CopyEmailButton({ email }: { email: string }) {
  const { copy, icon } = useCopyToClipboard()
  const hasCopied = icon === "check"

  const copyEmail = async () => {
    try {
      await copy(email)
    } catch {
      notifyFail({
        title: "Kunne ikke kopiere e-postadressen",
        message: "Sjekk om nettleseren tillater tilgang til utklippstavlen.",
      })
    }
  }

  return (
    <button
      type="button"
      aria-label={`Kopier e-postadressen ${email}`}
      title={email}
      onClick={copyEmail}
      className="col-start-3 flex min-h-8 min-w-0 max-w-full cursor-pointer items-center gap-2 text-sm hover:underline @max-md:w-8 @max-md:justify-center"
    >
      {hasCopied ? (
        <IconCheck className="size-4 shrink-0 text-green-700 dark:text-green-400" />
      ) : (
        <IconMail className="size-4 shrink-0" />
      )}
      <span className="hidden truncate @md:block">{email}</span>
      <span role="status" className="sr-only">
        {hasCopied ? "E-postadressen er kopiert." : ""}
      </span>
    </button>
  )
}
