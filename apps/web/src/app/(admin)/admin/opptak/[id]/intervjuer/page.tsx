"use client"

import { CommitteeTable } from "../../components/CommitteeTable"
import { NoAccessNotice } from "@admin/components/NoAccessNotice"
import { useApplicationPeriodGroupMatchingsQuery } from "../../queries"
import { Matching } from "../../components/Matching"
import { Text } from "@dotkomonline/ui"
import { useMemo } from "react"
import { useApplicationContext } from "../provider"
import { getInterviewHref, interviewTable } from "./[groupId]/components/InterviewTable"

export default function ApplicationInterviewsPage() {
  const { application, isOrganizer } = useApplicationContext()
  const { groupMatchings, isLoading } = useApplicationPeriodGroupMatchingsQuery(application.id)

  const getHref = useMemo(() => getInterviewHref(application.id), [application.id])

  if (!isOrganizer && application.interviewsPublishedAt === null && !isLoading) {
    return <NoAccessNotice />
  }

  const matched = groupMatchings.reduce((sum, group) => sum + group.matchedApplicants, 0)
  const total = groupMatchings.reduce((sum, group) => sum + group.totalApplicants, 0)
  const percentage = total === 0 ? 0 : Math.round((matched / total) * 100)
  const applicantCount = new Set(
    groupMatchings.flatMap((group) =>
      [...group.matchedInterviews, ...group.unmatchedApplicants].map((applicant) => applicant.applicationId)
    )
  ).size

  const canPublish = isOrganizer && application.interviewsPublishedAt === null

  return (
    <div className="flex flex-col gap-4">
      {isOrganizer && !isLoading && (
        <Text className="text-sm text-muted-foreground">
          {applicantCount} {applicantCount === 1 ? "søker" : "søkere"} · {matched} av {total} intervjuer satt opp (
          {percentage} %)
        </Text>
      )}

      <CommitteeTable
        {...interviewTable}
        getHref={getHref}
        rows={groupMatchings}
        isLoading={isLoading}
        initialSorting={[{ id: "interviews", desc: true }]}
        actions={canPublish ? <Matching application={application} /> : undefined}
      />
    </div>
  )
}
