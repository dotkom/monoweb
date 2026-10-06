import { useTRPC } from "@/utils/trpc/client"
import { SidequestSortBySchema, type SidequestFilterQuery, type SidequestStatus } from "@dotkomonline/rpc/sidequest"
import { useInfiniteQuery } from "@tanstack/react-query"
import { useMemo } from "react"

export const useSidequestsWithReview = (
  interestGroupId: string,
  status: SidequestStatus[],
  filter?: Pick<SidequestFilterQuery, "sortBy" | "orderBy">
) => {
  const trpc = useTRPC()
  const { data, ...query } = useInfiniteQuery({
    ...trpc.sidequest.findManyWithRequest.infiniteQueryOptions({
      interestGroupId,
      filter: {
        byStatus: status,
        sortBy: filter?.sortBy ?? SidequestSortBySchema.enum.start,
        orderBy: filter?.orderBy ?? "desc",
      },
    }),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  })

  const sidequestsWithReview = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data])

  return {
    sidequestsWithReview,
    ...query,
  }
}
