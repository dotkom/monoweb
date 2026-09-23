"use client"

import { NoAccessNotice } from "@admin/components/NoAccessNotice"
import { useGroupAbbreviationMap } from "@admin/grupper/queries"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import { useApplicationPeriodGroupMatchingsQuery } from "../../../queries"
import { Button, Title } from "@dotkomonline/ui"
import { IconCalendarTime } from "@tabler/icons-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useCallback, useMemo } from "react"
import { useApplicationContext } from "../../provider"
import { type ApplicantRow, ApplicantTable } from "./ApplicantTable"

export default function ApplicationGroupApplicantInfoPage() {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()
  const { application, isOrganizer } = useApplicationContext()
  const { groupMatchings, isLoading } = useApplicationPeriodGroupMatchingsQuery(application.id)
  const { abbreviationBySlug } = useGroupAbbreviationMap()

  const groupMatching = groupMatchings.find((matching) => matching.applicationGroupId === groupId)
  const committeeName =
    groupMatching === undefined ? null : (abbreviationBySlug.get(groupMatching.groupId) ?? groupMatching.groupId)

  useBreadcrumbLabel(
    breadcrumbPath("opptak", id, "sokere", groupId),
    committeeName,
    breadcrumbPath("opptak", id, "sokere")
  )

  const applicants: ApplicantRow[] = useMemo(
    () => [
      ...(groupMatching?.matchedInterviews ?? []).map((interview) => ({
        applicationId: interview.applicationId,
        name: interview.name,
        rank: "rank" in interview && typeof interview.rank === "number" ? interview.rank : null,
        interview,
      })),
      ...(groupMatching?.unmatchedApplicants ?? []).map((applicant) => ({
        applicationId: applicant.applicationId,
        name: applicant.name,
        rank: "rank" in applicant && typeof applicant.rank === "number" ? applicant.rank : null,
        interview: null,
      })),
    ],
    [groupMatching]
  )

  const getHref = useCallback(
    (applicant: ApplicantRow) => `/admin/opptak/${id}/sokere/${groupId}/${applicant.applicationId}`,
    [id, groupId]
  )

  if (isLoading) {
    return null
  }

  if ((!isOrganizer && application.interviewsPublishedAt === null) || groupMatching === undefined) {
    return <NoAccessNotice />
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Title element="h2" size="md">
          Søkere til {committeeName}
        </Title>
        <Button
          variant="outline"
          element={Link}
          href={`/admin/opptak/${id}/intervjuer/${groupId}`}
          icon={<IconCalendarTime className="size-4" />}
        >
          Se intervjuer
        </Button>
      </div>

      <ApplicantTable rows={applicants} getHref={getHref} isLoading={isLoading} />
    </div>
  )
}
