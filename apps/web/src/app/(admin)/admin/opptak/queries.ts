import { useTRPC } from "@/utils/trpc/client"
import type {
  CommitteeApplicationGroupId,
  CommitteeApplicationId,
  CommitteeApplicationPeriodId,
} from "@dotkomonline/rpc/committee-application"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"

const MAXIMUM_TIMEOUT_MS = 2_147_483_647

export const useHasPassed = (date: Date) => {
  const time = date.getTime()
  const [hasPassed, setHasPassed] = useState(() => Date.now() >= time)

  useEffect(() => {
    const remaining = time - Date.now()
    setHasPassed(remaining <= 0)

    if (remaining <= 0 || remaining > MAXIMUM_TIMEOUT_MS) {
      return
    }

    const timeout = setTimeout(() => setHasPassed(true), remaining)
    return () => clearTimeout(timeout)
  }, [time])

  return hasPassed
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
