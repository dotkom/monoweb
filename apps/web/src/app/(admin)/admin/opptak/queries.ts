import { useDeadlineTick } from "@/utils/use-deadline-tick"
import { useTRPC } from "@/utils/trpc/client"
import type {
  CommitteeApplicationGroupId,
  CommitteeApplicationId,
  CommitteeApplicationPeriodId,
} from "@dotkomonline/rpc/committee-application"
import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"

export const useHasPassed = (date: Date) => {
  useDeadlineTick(date)

  return Date.now() >= date.getTime()
}

export const useApplicationPeriodFindManyQuery = () => {
  const trpc = useTRPC()
  const { data, ...query } = useQuery(trpc.committeeApplication.findManyPeriods.queryOptions({}))

  const applicationPeriods = useMemo(() => data ?? [], [data])

  return { applicationPeriods, ...query }
}

export const useApplicationPeriodGetQuery = (applicationPeriodId: CommitteeApplicationPeriodId) => {
  const trpc = useTRPC()
  return useQuery(trpc.committeeApplication.getPeriodById.queryOptions({ applicationPeriodId }))
}

export const useApplicationPeriodGroupsQuery = (applicationPeriodId: CommitteeApplicationPeriodId) => {
  const trpc = useTRPC()
  const { data, ...query } = useQuery(trpc.committeeApplication.findManyGroups.queryOptions({ applicationPeriodId }))
  const applicationGroups = useMemo(() => data ?? [], [data])

  return { applicationGroups, ...query }
}

export const useApplicationPeriodGroupMatchingsQuery = (applicationPeriodId: CommitteeApplicationPeriodId) => {
  const trpc = useTRPC()
  const { data, ...query } = useQuery(
    trpc.committeeApplication.findManyGroupMatchings.queryOptions(
      { applicationPeriodId },
      {
        staleTime: 0,
        gcTime: 0,
      }
    )
  )
  const groupMatchings = useMemo(() => (query.isError ? [] : (data ?? [])), [data, query.isError])

  return { groupMatchings, ...query }
}

export const useApplicantDetailsQuery = (
  applicationId: CommitteeApplicationId,
  applicationGroupId: CommitteeApplicationGroupId
) => {
  const trpc = useTRPC()
  return useQuery(
    trpc.committeeApplication.getApplicantDetails.queryOptions(
      { applicationId, applicationGroupId },
      { staleTime: 0, gcTime: 0 }
    )
  )
}

export const useApplicationGroupInterviewBlocksQuery = (applicationGroupId: CommitteeApplicationGroupId) => {
  const trpc = useTRPC()
  const { data, ...query } = useQuery(
    trpc.committeeApplication.findManyInterviewBlocks.queryOptions({ applicationGroupId })
  )

  const interviewBlocks = useMemo(() => data ?? [], [data])

  return { interviewBlocks, ...query }
}
