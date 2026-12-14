"use client"

import { useGroupAbbreviationMap } from "@admin/grupper/queries"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import { useApplicantDetailsQuery } from "../../../../queries"
import { CopyButton } from "@admin/components/ResourceDetailLayout/ResourceDetailLayout"
import { EmptyCell, formatInterval, InterviewAttendees } from "../../../../components/Cells"
import { Badge, Text, Title } from "@dotkomonline/ui"
import {
  IconCalendarClock,
  IconMail,
  IconMapPin,
  IconPhone,
  IconSchool,
  IconUsers,
  IconUsersGroup,
  IconUserSquareRounded,
  type IconProps,
} from "@tabler/icons-react"
import { useParams } from "next/navigation"
import type { ComponentType, ReactNode } from "react"

interface FieldProps {
  icon: ComponentType<IconProps>
  label: string
  children: ReactNode
}

const Field = ({ icon: FieldIcon, label, children }: FieldProps) => (
  <div className="flex min-w-0 flex-col gap-0.5 sm:min-h-7 sm:flex-row sm:items-center sm:gap-4">
    <div className="flex w-36 shrink-0 items-center gap-1.5">
      <FieldIcon className="size-3.5 shrink-0 opacity-45" stroke={2} />
      <Text element="span" className="text-sm text-muted-foreground">
        {label}
      </Text>
    </div>
    <div className="min-w-0 flex-1">{children}</div>
  </div>
)

interface SectionProps {
  icon: ComponentType<IconProps>
  title: string
  children: ReactNode
}

const Section = ({ icon: SectionIcon, title, children }: SectionProps) => (
  <div className="flex flex-col gap-3">
    <div className="flex items-center gap-1.5">
      <SectionIcon className="size-4 shrink-0 opacity-45" stroke={2} />
      <Title element="h3" className="text-sm font-semibold">
        {title}
      </Title>
    </div>
    {children}
  </div>
)

const Panel = ({ icon: PanelIcon, title, children }: SectionProps) => (
  <section className="flex flex-col gap-5">
    <div className="flex items-center gap-2.5">
      <PanelIcon
        className="size-8 shrink-0 rounded-lg bg-blue-500/10 p-1.5 text-blue-600 dark:text-blue-400"
        stroke={2}
      />
      <Title element="h3" className="text-lg">
        {title}
      </Title>
    </div>
    {children}
  </section>
)

interface CopyableValueProps {
  value: string | null
  emptyLabel: string
}

const CopyableValue = ({ value, emptyLabel }: CopyableValueProps) => {
  if (value === null) {
    return <EmptyCell>{emptyLabel}</EmptyCell>
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Text className="min-w-0 truncate text-sm">{value}</Text>
      <CopyButton value={value} compact />
    </div>
  )
}

export default function ApplicantDetailsPage() {
  const { id, groupId, applicationId } = useParams<{ id: string; groupId: string; applicationId: string }>()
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

  return (
    <div className="flex max-w-3xl flex-col gap-10">
      <Title element="h2" className="text-2xl">
        {applicant.name}
      </Title>

      <Panel icon={IconUserSquareRounded} title="Informasjon">
        <div className="flex flex-col gap-1">
          <Field icon={IconMail} label="E-post">
            <CopyableValue value={applicant.email} emptyLabel="Ingen e-post" />
          </Field>
          <Field icon={IconPhone} label="Telefonnummer">
            <CopyableValue value={applicant.phone} emptyLabel="Ingen telefonnummer" />
          </Field>
          <Field icon={IconSchool} label="Klassetrinn">
            {applicant.studyYear === null ? (
              <EmptyCell>Ukjent</EmptyCell>
            ) : (
              <Text className="text-sm">{applicant.studyYear}. klasse</Text>
            )}
          </Field>
        </div>

        <Section icon={IconUserSquareRounded} title="Om søkeren">
          <Text className="max-w-prose whitespace-pre-wrap text-sm leading-relaxed">{applicant.aboutMe}</Text>
        </Section>

        {"alsoAppliedToDotdagene" in applicant && (
          <Field icon={IconUsersGroup} label="Søkt Dotdagene">
            <Text className="text-sm">{applicant.alsoAppliedToDotdagene ? "Ja" : "Nei"}</Text>
          </Field>
        )}

        {"availability" in applicant && (
          <Section icon={IconUsersGroup} title="Komitéer søkeren har søkt på">
            <div className="flex flex-col gap-2">
              {applicant.groupSelections.map((selection) => (
                <div
                  key={selection.applicationGroupId}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-input px-4 py-3"
                >
                  <Badge color="gray" variant="default" className="tabular-nums">
                    {selection.rank}. valg
                  </Badge>
                  <Text element="span" className="text-sm font-medium">
                    {abbreviationBySlug.get(selection.groupId) ?? selection.groupId}
                  </Text>

                  {selection.interview === null ? (
                    <EmptyCell>Ingen intervju satt opp</EmptyCell>
                  ) : (
                    <>
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <IconCalendarClock className="size-3.5 shrink-0 opacity-45" stroke={2} />
                        {formatInterval(selection.interview)}
                      </span>
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <IconMapPin className="size-3.5 shrink-0 opacity-45" stroke={2} />
                        {selection.interview.locationName}
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
          </Section>
        )}
      </Panel>

      {groupSelection !== undefined && !("availability" in applicant) && (
        <Panel icon={IconCalendarClock} title="Intervju">
          {groupSelection.interview === null ? (
            <EmptyCell>Ingen intervju satt opp</EmptyCell>
          ) : (
            <div className="flex flex-col gap-1">
              <Field icon={IconCalendarClock} label="Tidspunkt">
                <Text className="text-sm">{formatInterval(groupSelection.interview)}</Text>
              </Field>
              <Field icon={IconMapPin} label="Rom">
                <div className="flex items-center gap-2">
                  <Text className="text-sm">{groupSelection.interview.locationName}</Text>
                  {groupSelection.interview.locationUrl !== null && (
                    <CopyButton value={groupSelection.interview.locationUrl} label="Kopier link" compact />
                  )}
                </div>
              </Field>
              <Field icon={IconUsers} label="Deltagere">
                <InterviewAttendees attendees={groupSelection.interview.attendees} emptyLabel="Ingen deltar ennå" />
              </Field>
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}
