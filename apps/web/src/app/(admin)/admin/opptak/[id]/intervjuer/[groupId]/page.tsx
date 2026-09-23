"use client"

import { NoAccessNotice } from "@admin/components/NoAccessNotice"
import { useGroupAbbreviationMap } from "@admin/grupper/queries"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import { useApplicationPeriodGroupMatchingsQuery } from "../../../queries"
import { Button, Title } from "@dotkomonline/ui"
import { IconUsers } from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"
import { useParams } from "next/navigation"
import { useApplicationContext } from "../../provider"
import { InterviewCalendar } from "./components/InterviewCalendar"
import { UnmatchedApplicants } from "./components/UnmatchedApplicants"

export default function ApplicationGroupInterviewsPage() {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()
  const [focusDate, setFocusDate] = useState<Date>()
  const { application, isOrganizer } = useApplicationContext()
  const { groupMatchings, isLoading } = useApplicationPeriodGroupMatchingsQuery(application.id)
  const { abbreviationBySlug } = useGroupAbbreviationMap()

  const groupMatching = groupMatchings.find((matching) => matching.applicationGroupId === groupId)
  const committeeName =
    groupMatching === undefined ? null : (abbreviationBySlug.get(groupMatching.groupId) ?? groupMatching.groupId)

  useBreadcrumbLabel(
    breadcrumbPath("opptak", id, "intervjuer", groupId),
    committeeName,
    breadcrumbPath("opptak", id, "intervjuer")
  )

  if (isLoading) {
    return null
  }

  if (!isOrganizer && application.interviewsPublishedAt === null) {
    return <NoAccessNotice />
  }

  if (groupMatching === undefined || committeeName === null) {
    return <NoAccessNotice />
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Title element="h2" size="md">
          Intervjuer for {committeeName}
        </Title>
        <Button
          variant="outline"
          element={Link}
          href={`/admin/opptak/${id}/sokere/${groupId}`}
          icon={<IconUsers className="size-4" />}
        >
          Se søkere
        </Button>
      </div>

      <UnmatchedApplicants applicants={groupMatching.unmatchedApplicants} onAssigned={setFocusDate} />
      <InterviewCalendar
        period={application}
        interviews={groupMatching.matchedInterviews}
        focusDate={focusDate}
        onFocusDate={setFocusDate}
      />
    </div>
  )
}
