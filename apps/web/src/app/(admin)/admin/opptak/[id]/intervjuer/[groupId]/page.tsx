"use client"

import { NoAccessNotice } from "@admin/components/NoAccessNotice"
import { useGroupAbbreviationMap } from "@admin/grupper/queries"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import { useAuthenticatedUser } from "@admin/lib/use-authenticated-user"
import { useSetInterviewAttendanceMutation } from "../../../mutations"
import { useApplicationPeriodGroupMatchingsQuery } from "../../../queries"
import { DataTable, Title } from "@dotkomonline/ui"
import { getCoreRowModel, useReactTable } from "@tanstack/react-table"
import { useParams } from "next/navigation"
import { useCallback, useMemo } from "react"
import { useApplicationContext } from "../../provider"
import { InterviewCalendarHeader } from "./components/InterviewCalendarHeader"
import { InterviewCalendar } from "./components/InterviewCalendar"
import { unmatchedApplicantTable, type UnmatchedApplicant } from "./components/UnmatchedApplicantTable"

const NO_UNMATCHED_APPLICANTS: UnmatchedApplicant[] = []

export default function ApplicationGroupInterviewsPage() {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()
  const { application, isOrganizer } = useApplicationContext()
  const { groupMatchings, isLoading } = useApplicationPeriodGroupMatchingsQuery(application.id)
  const { dbUser } = useAuthenticatedUser()
  const { abbreviationBySlug } = useGroupAbbreviationMap()

  const groupMatching = groupMatchings.find((matching) => matching.applicationGroupId === groupId)
  const committeeName =
    groupMatching === undefined ? null : (abbreviationBySlug.get(groupMatching.groupId) ?? groupMatching.groupId)

  useBreadcrumbLabel(
    breadcrumbPath("opptak", id, "intervjuer", groupId),
    committeeName,
    breadcrumbPath("opptak", id, "intervjuer")
  )

  const { mutate: setInterviewAttendance } = useSetInterviewAttendanceMutation()

  const addedInterviewIds = useMemo(
    () =>
      new Set(
        groupMatching?.matchedInterviews
          .filter((interview) => interview.attendees.some((attendee) => attendee.userId === dbUser?.id))
          .map((interview) => interview.applicationId)
      ),
    [groupMatching, dbUser]
  )

  const addInterview = useCallback(
    (applicationId: string) => {
      setInterviewAttendance({ applicationId, applicationGroupId: groupId, isAttending: true })
    },
    [setInterviewAttendance, groupId]
  )

  const removeInterview = useCallback(
    (applicationId: string) => {
      setInterviewAttendance({ applicationId, applicationGroupId: groupId, isAttending: false })
    },
    [setInterviewAttendance, groupId]
  )

  const unmatchedApplicants = groupMatching?.unmatchedApplicants ?? NO_UNMATCHED_APPLICANTS

  const unmatchedTable = useReactTable({
    ...unmatchedApplicantTable,
    data: unmatchedApplicants,
    state: {
      columnVisibility: {
        availability: isOrganizer,
      },
    },
    getCoreRowModel: getCoreRowModel(),
  })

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
      <Title element="h2" className="text-2xl">
        Intervjutider for {committeeName}
      </Title>

      {unmatchedApplicants.length > 0 && (
        <div className="flex flex-col gap-2">
          <Title element="h3" className="text-lg">
            Søkere uten intervju
          </Title>
          <DataTable table={unmatchedTable} />
        </div>
      )}

      <InterviewCalendarHeader />

      <InterviewCalendar
        period={application}
        interviews={groupMatching.matchedInterviews}
        addedInterviewIds={addedInterviewIds}
        onAddInterview={addInterview}
        onRemoveInterview={removeInterview}
      />
    </div>
  )
}
