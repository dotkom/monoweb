"use client"

import { useUser } from "@auth0/nextjs-auth0"
import type { TZDate } from "@date-fns/tz"
import {
  canEndInterestGroupMembership,
  findActiveGroupMembershipIn,
  getGroupDisplayName,
  type Group,
  type GroupMembership,
} from "@dotkomonline/rpc/group"
import type { SidequestView } from "@dotkomonline/rpc/sidequest"
import { TextLink, Title } from "@dotkomonline/ui"
import { usePathname, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { InterestGroupList } from "./components/InterestGroupList"
import { SidequestDrawer } from "./components/SidequestDrawer"
import { SidequestList } from "./components/SidequestList"
import { SidequestToolbar } from "./components/SidequestToolbar"
import {
  useCurrentUserGroupMembershipsQuery,
  useInterestGroupsQuery,
  useSidequestByIdQuery,
  useSidequestsInfiniteQuery,
  type SidequestFindManyPage,
} from "./queries"
import { getFutureSidequestsQuery, getPastSidequestsQuery } from "./sidequest-list-query"
import { useToggleInterestGroupMembership } from "./use-toggle-interest-group-membership"

interface Props {
  now: TZDate
  userId?: string
  isLoggedIn: boolean
  interestGroups: Group[]
  currentUserGroupMemberships: GroupMembership[]
  firstPageOfFutureSidequests: SidequestFindManyPage
  firstPageOfPastSidequests: SidequestFindManyPage
}

export const SidequestListPage = ({
  now,
  userId: initialUserId,
  isLoggedIn: initialIsLoggedIn,
  interestGroups: initialInterestGroups,
  currentUserGroupMemberships: initialCurrentUserGroupMemberships,
  firstPageOfFutureSidequests,
  firstPageOfPastSidequests,
}: Props) => {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user } = useUser()
  const userId = user?.sub ?? initialUserId
  const isLoggedIn = initialIsLoggedIn || userId !== undefined

  const selectedSidequestId = searchParams.get("id")
  const selectedInterestGroupSlug = searchParams.get("group")

  const [isSidequestDrawerClosing, setIsSidequestDrawerClosing] = useState(false)

  const { interestGroups } = useInterestGroupsQuery(initialInterestGroups)
  const { memberships: currentUserGroupMemberships } = useCurrentUserGroupMembershipsQuery(
    userId,
    initialCurrentUserGroupMemberships
  )

  const { toggleInterestGroupMembership, isMembershipPending } =
    useToggleInterestGroupMembership(currentUserGroupMemberships)

  const selectedInterestGroup = useMemo(() => {
    if (selectedInterestGroupSlug === null || selectedInterestGroupSlug === "") {
      return null
    }

    return interestGroups.find((group) => group.slug === selectedInterestGroupSlug) ?? null
  }, [interestGroups, selectedInterestGroupSlug])

  const isUnfiltered = selectedInterestGroup === null
  const groupFilter = selectedInterestGroup !== null ? [selectedInterestGroup.slug] : undefined

  const currentUserInterestGroups = interestGroups.filter(
    (group) => findActiveGroupMembershipIn(currentUserGroupMemberships, group.slug) !== null
  )

  const sortedInterestGroups = interestGroups.toSorted(compareInterestGroupsByDisplayName)

  const sortedCurrentUserInterestGroups = currentUserInterestGroups.toSorted((leftGroup, rightGroup) => {
    const leftActiveMembership = findActiveGroupMembershipIn(currentUserGroupMemberships, leftGroup.slug)
    const rightActiveMembership = findActiveGroupMembershipIn(currentUserGroupMemberships, rightGroup.slug)
    const leftCanEndMembership = leftActiveMembership !== null && canEndInterestGroupMembership(leftActiveMembership)
    const rightCanEndMembership = rightActiveMembership !== null && canEndInterestGroupMembership(rightActiveMembership)

    if (leftCanEndMembership !== rightCanEndMembership) {
      if (leftCanEndMembership) {
        return 1
      }

      return -1
    }

    return compareInterestGroupsByDisplayName(leftGroup, rightGroup)
  })

  const {
    sidequests: futureSidequests,
    fetchNextPage: fetchNextFuturePage,
    hasNextPage: hasNextFuturePage,
    isFetchingNextPage: isFetchingNextFuturePage,
    isPlaceholderData: isFuturePlaceholderData,
    isLoading: isFutureLoading,
  } = useSidequestsInfiniteQuery(
    getFutureSidequestsQuery(now, groupFilter),
    isUnfiltered ? firstPageOfFutureSidequests : undefined
  )

  const {
    sidequests: pastSidequests,
    fetchNextPage: fetchNextPastPage,
    hasNextPage: hasNextPastPage,
    isFetchingNextPage: isFetchingNextPastPage,
    isPlaceholderData: isPastPlaceholderData,
    isLoading: isPastLoading,
  } = useSidequestsInfiniteQuery(
    getPastSidequestsQuery(now, groupFilter),
    isUnfiltered ? firstPageOfPastSidequests : undefined
  )

  const { data: fetchedSidequest } = useSidequestByIdQuery(selectedSidequestId)
  const [displayedSidequest, setDisplayedSidequest] = useState<SidequestView | null>(null)

  useEffect(() => {
    if (fetchedSidequest !== undefined && fetchedSidequest !== null) {
      setDisplayedSidequest(fetchedSidequest)
    }
  }, [fetchedSidequest])

  const isSidequestDrawerOpen =
    selectedSidequestId !== null &&
    !isSidequestDrawerClosing &&
    displayedSidequest !== null &&
    displayedSidequest.id === selectedSidequestId

  useEffect(() => {
    if (selectedSidequestId === null) {
      setIsSidequestDrawerClosing(false)
    }
  }, [selectedSidequestId])

  const replaceSearchParams = (params: URLSearchParams) => {
    const query = params.toString()
    const url = query.length > 0 ? `${pathname}?${query}` : pathname
    window.history.replaceState(null, "", url)
  }

  const removeSidequestSearchParam = () => {
    const params = new URLSearchParams(searchParams.toString())
    params.delete("id")
    params.delete("sidequest")
    replaceSearchParams(params)
  }

  const handleSidequestDrawerOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      return
    }

    setIsSidequestDrawerClosing(true)
    removeSidequestSearchParam()
  }

  const onMembershipToggle = (interestGroupId: string) => {
    const interestGroup = interestGroups.find((group) => group.slug === interestGroupId)
    if (interestGroup === undefined) {
      return
    }

    toggleInterestGroupMembership(interestGroup)
  }

  const toggleSelect = (interestGroup: Group | null) => {
    const params = new URLSearchParams(searchParams.toString())

    if (interestGroup === null || selectedInterestGroup?.slug === interestGroup.slug) {
      params.delete("group")
    } else {
      params.set("group", interestGroup.slug)
    }

    replaceSearchParams(params)
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <Title element="h1" size="xl">
          Sidequests
        </Title>
        <div className="flex flex-col gap-1 text-muted-foreground">
          <TextLink href="/interessegrupper" className="text-sm w-fit">
            Se alle interessegrupper
          </TextLink>
        </div>
      </header>

      <div className="flex items-start gap-8">
        <aside className="sticky top-28 hidden h-fit max-h-[calc(100dvh-8rem)] w-64 shrink-0 overflow-y-auto pr-1 lg:block">
          <InterestGroupList
            interestGroups={sortedInterestGroups}
            currentUserInterestGroups={sortedCurrentUserInterestGroups}
            currentUserGroupMemberships={currentUserGroupMemberships}
            selectedInterestGroup={selectedInterestGroup}
            onSelectInterestGroup={toggleSelect}
            onMembershipToggle={onMembershipToggle}
            isLoggedIn={isLoggedIn}
            isMembershipPending={isMembershipPending}
          />
        </aside>

        <main className="flex flex-col gap-2 w-full min-w-0 max-w-3xl">
          <SidequestToolbar
            interestGroups={sortedInterestGroups}
            currentUserInterestGroups={sortedCurrentUserInterestGroups}
            currentUserGroupMemberships={currentUserGroupMemberships}
            selectedInterestGroup={selectedInterestGroup}
            onSelectInterestGroup={toggleSelect}
            onMembershipToggle={onMembershipToggle}
            isLoggedIn={isLoggedIn}
            isMembershipPending={isMembershipPending}
          />

          <SidequestList
            futureSidequests={futureSidequests}
            pastSidequests={pastSidequests}
            currentUserGroupMemberships={currentUserGroupMemberships}
            fetchNextFuturePage={fetchNextFuturePage}
            isFetchingNextFuturePage={isFetchingNextFuturePage}
            hasNextFuturePage={hasNextFuturePage}
            fetchNextPastPage={fetchNextPastPage}
            isFetchingNextPastPage={isFetchingNextPastPage}
            hasNextPastPage={hasNextPastPage}
            isPlaceholderData={isFuturePlaceholderData || isPastPlaceholderData}
            isLoading={isFutureLoading || isPastLoading}
            isLoggedIn={isLoggedIn}
            userId={userId}
          />
        </main>
      </div>

      <SidequestDrawer
        sidequest={displayedSidequest}
        isOpen={isSidequestDrawerOpen}
        onOpenChange={handleSidequestDrawerOpenChange}
        onCloseComplete={() => {
          setDisplayedSidequest(null)
        }}
        userId={userId ?? null}
        isLoggedIn={isLoggedIn}
      />
    </div>
  )
}

function compareInterestGroupsByDisplayName(leftGroup: Group, rightGroup: Group) {
  return getGroupDisplayName(leftGroup).localeCompare(getGroupDisplayName(rightGroup), "nb")
}
