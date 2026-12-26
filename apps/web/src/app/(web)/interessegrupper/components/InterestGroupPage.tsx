"use client"

import { EventList } from "@/app/arrangementer/components/EventList"
import { useFullPathname } from "@/utils/use-full-pathname"
import { useTRPC } from "@/utils/trpc/client"
import {
  type Group,
  type GroupMember,
  GroupMemberVisibilitySchema,
  GroupRoleTypeEnum,
  type InterestGroupCommentThread,
  findActiveGroupMembership,
  getGroupDisplayName,
  getInterestGroupAdminUrl,
  hasGroupMembershipRoleType,
  isGroupMemberActive,
  isGroupMemberVisible,
  sortGroupMembersByRoleThenSeniority,
} from "@dotkomonline/rpc/group"
import type { TZDate } from "@date-fns/tz"
import type { EventWithAttendanceSummary } from "@dotkomonline/rpc/event"
import type { UserId } from "@dotkomonline/rpc/user"
import { Button, Title } from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { useQueries } from "@tanstack/react-query"
import { getGroupEasterEgg } from "../../grupper/components/easter-eggs"
import { GroupPageHeader } from "../../grupper/components/GroupPageHeader"
import { WanderingMascot } from "../../grupper/components/WanderingMascot"
import { SidequestList } from "../../sidequests/components/SidequestList"
import { useSidequestsInfiniteQuery, type SidequestFindManyPage } from "../../sidequests/queries"
import { getFutureSidequestsQuery, getPastSidequestsQuery } from "../../sidequests/sidequest-list-query"
import { InterestGroupCommentSection } from "../[slug]/components/InterestGroupCommentSection"
import { useInterestGroupView } from "../use-interest-group-view"
import { InterestGroupMembers } from "./InterestGroupMembers"

interface Props {
  interestGroup: Group
  userId?: UserId
  initialMembers: Map<UserId, GroupMember>
  initialComments?: InterestGroupCommentThread[]
  initialFutureSidequests: SidequestFindManyPage
  initialPastSidequests: SidequestFindManyPage
  futureEvents: EventWithAttendanceSummary[]
  pastEvents: EventWithAttendanceSummary[]
  now: TZDate
}

export const InterestGroupPage = ({
  interestGroup,
  userId,
  initialMembers,
  initialComments,
  initialFutureSidequests,
  initialPastSidequests,
  futureEvents,
  pastEvents,
  now,
}: Props) => {
  const trpc = useTRPC()
  const fullPathname = useFullPathname()
  const canSeeMembers = interestGroup.memberVisibility !== GroupMemberVisibilitySchema.enum.NONE

  const [{ data: members }, commentsQuery] = useQueries({
    queries: [
      {
        ...trpc.group.getMembers.queryOptions(interestGroup.slug),
        initialData: initialMembers,
      },
      {
        ...trpc.group.findManyInterestGroupComments.queryOptions(interestGroup.slug),
        initialData: initialComments,
        enabled: userId !== undefined,
      },
    ],
  })

  const view = useInterestGroupView({ interestGroup, groupMembers: members, initialUserId: userId })

  const futureSidequestsQuery = useSidequestsInfiniteQuery(
    getFutureSidequestsQuery(now, [interestGroup.slug]),
    initialFutureSidequests
  )
  const pastSidequestsQuery = useSidequestsInfiniteQuery(
    getPastSidequestsQuery(now, [interestGroup.slug]),
    initialPastSidequests
  )

  const handleToggleMembership = () => {
    view.toggleMembership(interestGroup)
  }

  const membersToShow = [...members.values()].filter((member) =>
    isGroupMemberVisible(member, interestGroup.memberVisibility, view.userId)
  )

  const activeMembers = sortGroupMembersByRoleThenSeniority(
    [...membersToShow].filter((member) => isGroupMemberActive(member))
  )

  const leader = [...members.values()].find((member) => {
    const membership = findActiveGroupMembership(member)
    if (membership === null) {
      return false
    }

    return hasGroupMembershipRoleType(membership, GroupRoleTypeEnum.LEADER)
  })

  const easterEgg = getGroupEasterEgg(getGroupDisplayName(interestGroup))
  const displayName = getGroupDisplayName(interestGroup)
  const hasEvents = futureEvents.length > 0 || pastEvents.length > 0

  return (
    <div className="flex flex-col gap-8">
      <GroupPageHeader
        group={interestGroup}
        leader={leader}
        isLoggedIn={view.isLoggedIn}
        manageGroupUrl={view.canManage ? getInterestGroupAdminUrl(interestGroup.slug) : undefined}
      />
      {!canSeeMembers && (
        <div className="flex items-center justify-between border-b border-gray-200 pb-6 dark:border-stone-700">
          <Title element="h2" className="text-lg">
            Medlemskap
          </Title>
          {!view.isLoggedIn ? (
            <Button
              variant="default"
              element="a"
              href={createAuthorizeUrl({ returnTo: fullPathname })}
              className="w-fit"
            >
              Logg inn for å bli medlem
            </Button>
          ) : (
            (!view.isMember || view.canLeave) && (
              <Button
                variant={view.isMember ? "outline" : "default"}
                onClick={handleToggleMembership}
                disabled={view.isMembershipPending}
                className="w-fit"
              >
                {view.isMember ? "Forlat gruppe" : "Bli medlem"}
              </Button>
            )
          )}
        </div>
      )}

      {canSeeMembers && (
        <InterestGroupMembers
          members={activeMembers}
          currentUserId={view.userId}
          isMember={view.isMember}
          canLeave={view.canLeave}
          isMembershipPending={view.isMembershipPending}
          onToggleMembership={handleToggleMembership}
        />
      )}

      <InterestGroupCommentSection
        interestGroup={interestGroup}
        threads={commentsQuery.data}
        user={view.user}
        isLoggedIn={view.isLoggedIn}
        canComment={view.canComment}
        isCommentAccessPending={view.isAuthLoading || (!view.isMember && view.isAuthorizationPending)}
        isMembershipPending={view.isMembershipPending}
        hasCommentsError={commentsQuery.isError}
        isCommentsPending={commentsQuery.isPending}
        onJoin={handleToggleMembership}
        onRetryComments={() => {
          void commentsQuery.refetch()
        }}
      />

      <div className="flex flex-col gap-2">
        <Title>Sidequests</Title>
        <SidequestList
          futureSidequests={futureSidequestsQuery.sidequests}
          pastSidequests={pastSidequestsQuery.sidequests}
          currentUserGroupMemberships={view.memberships}
          fetchNextFuturePage={futureSidequestsQuery.fetchNextPage}
          isFetchingNextFuturePage={futureSidequestsQuery.isFetchingNextPage}
          hasNextFuturePage={futureSidequestsQuery.hasNextPage}
          fetchNextPastPage={pastSidequestsQuery.fetchNextPage}
          isFetchingNextPastPage={pastSidequestsQuery.isFetchingNextPage}
          hasNextPastPage={pastSidequestsQuery.hasNextPage}
          isPlaceholderData={futureSidequestsQuery.isPlaceholderData || pastSidequestsQuery.isPlaceholderData}
          isLoading={futureSidequestsQuery.isLoading || pastSidequestsQuery.isLoading}
          isLoggedIn={view.isLoggedIn}
          userId={view.userId}
        />
      </div>

      {hasEvents && (
        <div className="flex flex-col gap-4">
          <Title>{displayName !== "" ? `${displayName}s arrangementer` : "Gruppens arrangementer"}</Title>
          <EventList futureEvents={futureEvents} pastEvents={pastEvents} userId={view.userId} />
        </div>
      )}

      {easterEgg?.mascot !== undefined && <WanderingMascot config={easterEgg.mascot} />}
    </div>
  )
}
