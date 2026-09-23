"use client"

import { CopyButton } from "@admin/components/ResourceDetailLayout/ResourceDetailLayout"
import { useGroupAbbreviationMap } from "@admin/grupper/queries"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import { Badge, Text, Title } from "@dotkomonline/ui"
import { IconCalendarClock, IconMail, IconPhone } from "@tabler/icons-react"
import { useParams } from "next/navigation"
import { AssignInterview } from "../../../../components/AssignInterview"
import { EmptyCell, formatInterval, InterviewLocation } from "../../../../components/Cells"
import { useApplicantDetailsQuery } from "../../../../queries"
import { useApplicationContext } from "../../../provider"

export default function ApplicantDetailsPage() {
  const { id, groupId, applicationId } = useParams<{ id: string; groupId: string; applicationId: string }>()
  const { application, isOrganizer } = useApplicationContext()
  const { data: applicant, isLoading, isError } = useApplicantDetailsQuery(applicationId, groupId)
  const { abbreviationBySlug } = useGroupAbbreviationMap()

  const groupSelection = applicant?.groupSelections.find((selection) => selection.applicationGroupId === groupId)
  const committeeName =
    groupSelection === undefined ? null : (abbreviationBySlug.get(groupSelection.groupId) ?? groupSelection.groupId)

  useBreadcrumbLabel(breadcrumbPath("opptak", id, "sokere", groupId), committeeName)
  useBreadcrumbLabel(
    breadcrumbPath("opptak", id, "sokere", groupId, applicationId),
    !isError ? (applicant?.name ?? null) : null,
    breadcrumbPath("opptak", id, "sokere", groupId)
  )

  if (isError || isLoading || applicant === undefined) {
    return null
  }

  const selections = isOrganizer
    ? applicant.groupSelections
    : applicant.groupSelections.filter((selection) => selection.applicationGroupId === groupId)

  return (
    <div className="@container flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Title element="h2" className="wrap-anywhere text-2xl">
            {applicant.name}
          </Title>
          <Text className="text-sm text-muted-foreground">
            {applicant.studyYear === null ? "Ukjent klassetrinn" : `${applicant.studyYear}. klasse`}
          </Text>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex min-w-0 items-center gap-2">
            <IconMail aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            {applicant.email === null ? (
              <EmptyCell>Ingen e-post</EmptyCell>
            ) : (
              <>
                <a href={`mailto:${applicant.email}`} className="wrap-anywhere hover:underline">
                  {applicant.email}
                </a>
                <CopyButton value={applicant.email} label="Kopier e-postadresse" iconOnly />
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <IconPhone aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            {applicant.phone === null ? (
              <EmptyCell>Ingen telefonnummer</EmptyCell>
            ) : (
              <>
                <a href={`tel:${applicant.phone}`} className="hover:underline">
                  {applicant.phone}
                </a>
                <CopyButton value={applicant.phone} label="Kopier telefonnummer" iconOnly />
              </>
            )}
          </div>
        </div>
      </header>

      <div className="grid gap-6 @3xl:grid-cols-[3fr_2fr] @3xl:gap-10">
        <section className="flex min-w-0 flex-col gap-2">
          <Title element="h3" size="sm">
            Om søkeren
          </Title>
          <Text className="max-w-prose leading-relaxed wrap-anywhere whitespace-pre-wrap">{applicant.aboutMe}</Text>
          {"alsoAppliedToDotdagene" in applicant && (
            <Text className="text-sm text-muted-foreground">
              {applicant.alsoAppliedToDotdagene ? "Har også søkt Dotdagene" : "Har ikke søkt Dotdagene"}
            </Text>
          )}
        </section>

        <section className="flex min-w-0 flex-col gap-3">
          <Title element="h3" size="sm">
            {isOrganizer ? "Komitévalg og intervjuer" : "Intervju"}
          </Title>
          <ul className="flex flex-col gap-2">
            {selections.map((selection) => (
              <li
                key={selection.applicationGroupId}
                className="flex flex-col gap-1.5 rounded-xl bg-gray-100 px-4 py-3 text-sm dark:bg-stone-800"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">
                    {abbreviationBySlug.get(selection.groupId) ?? selection.groupId}
                  </span>
                  {"rank" in selection && typeof selection.rank === "number" && (
                    <Badge color="blue" variant="default">
                      {selection.rank}. prioritet
                    </Badge>
                  )}
                </div>
                {selection.interview === null ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground">Intervju ikke satt opp</span>
                    {application.interviewsPublishedAt !== null && (
                      <AssignInterview groupSelectionId={selection.groupSelectionId} name={applicant.name} />
                    )}
                  </div>
                ) : (
                  <>
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <IconCalendarClock aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                      {formatInterval(selection.interview)}
                    </span>
                    <InterviewLocation interview={selection.interview} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
