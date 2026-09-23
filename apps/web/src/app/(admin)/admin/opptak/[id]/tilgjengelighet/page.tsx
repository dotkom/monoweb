"use client"

import { CommitteeTable } from "../../components/CommitteeTable"
import { useApplicationPeriodGroupsQuery } from "../../queries"
import { useApplicationContext } from "../provider"
import { availabilityTable } from "./[groupId]/components/AvailabilityTable"

export default function ApplicationStatusPage() {
  const { application } = useApplicationContext()
  const { applicationGroups, isLoading } = useApplicationPeriodGroupsQuery(application.id)

  return (
    <div className="flex flex-col gap-4">
      <CommitteeTable {...availabilityTable} rows={applicationGroups} isLoading={isLoading} />
    </div>
  )
}
