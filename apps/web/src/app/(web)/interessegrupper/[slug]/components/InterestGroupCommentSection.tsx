"use client"

import { Link } from "@/components/link"
import { useTRPC } from "@/utils/trpc/client"
import { useFullPathname } from "@/utils/use-full-pathname"
import { getInterestGroupCommentsUrl, type Group, type InterestGroupCommentThread } from "@dotkomonline/rpc/group"
import type { User } from "@dotkomonline/rpc/user"
import { Button, Text, Title, toast } from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { getThreadLastActivityDate } from "./interest-group-comment-utils"
import { InterestGroupCommentCard } from "./InterestGroupCommentCard"
import { InterestGroupCommentInput } from "./InterestGroupCommentInput"

const PREVIEW_COUNT = 3

interface Props {
  interestGroup: Group
  threads: InterestGroupCommentThread[] | undefined
  user?: User
  isLoggedIn: boolean
  canComment: boolean
  isCommentAccessPending: boolean
  isMembershipPending: boolean
  hasCommentsError: boolean
  isCommentsPending: boolean
  onJoin: () => void
  onRetryComments: () => void
}

export const InterestGroupCommentSection = ({
  interestGroup,
  threads,
  user,
  isLoggedIn,
  canComment,
  isCommentAccessPending,
  isMembershipPending,
  hasCommentsError,
  isCommentsPending,
  onJoin,
  onRetryComments,
}: Props) => {
  const trpc = useTRPC()
  const router = useRouter()
  const queryClient = useQueryClient()
  const fullPathname = useFullPathname()

  const threadsToShow = (threads ?? []).slice(0, PREVIEW_COUNT)

  const create = useMutation(
    trpc.group.createInterestGroupComment.mutationOptions({
      onSuccess: async (comment) => {
        await queryClient.invalidateQueries({
          queryKey: trpc.group.findManyInterestGroupComments.queryKey(interestGroup.slug),
        })
        router.push(getInterestGroupCommentsUrl(interestGroup.slug, comment.id))
      },
      onError: () => {
        toast.add({
          type: "error",
          title: "Kunne ikke publisere samtalen",
          description: "Prøv igjen om litt.",
        })
      },
    })
  )

  const handleCreateComment = async (body: string) => {
    await create.mutateAsync({
      interestGroupId: interestGroup.slug,
      data: {
        body,
      },
    })
  }

  if (!isLoggedIn) {
    return (
      <div className="flex flex-col gap-4">
        <Title>Samtaler</Title>
        <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 p-3.5 dark:border-stone-700 dark:bg-stone-800">
          <Text className="text-sm text-muted-foreground font-medium">Logg inn for å se og delta i samtaler</Text>
          <Button element={Link} href={createAuthorizeUrl({ returnTo: fullPathname })} size="sm" variant="default">
            Logg inn
          </Button>
        </div>
      </div>
    )
  }

  const threadCount = threads?.length ?? 0
  const allConversationsLabel = threadCount === 0 ? "Se alle samtaler" : `Se alle samtaler (${threadCount})`

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Title>Samtaler</Title>
        <Button element={Link} href={getInterestGroupCommentsUrl(interestGroup.slug)} variant="outline" size="sm">
          {allConversationsLabel}
        </Button>
      </div>

      <InterestGroupCommentInput
        user={user}
        isLoggedIn={isLoggedIn}
        canComment={canComment}
        isCommentAccessPending={isCommentAccessPending}
        onSubmit={handleCreateComment}
        onJoin={onJoin}
        isPending={create.isPending}
        isJoinPending={isMembershipPending}
      />

      {hasCommentsError ? (
        <div className="flex flex-col items-start gap-2">
          <Text className="text-sm text-muted-foreground">Samtalene kunne ikke lastes inn.</Text>
          <Button variant="outline" size="sm" className="w-fit" onClick={onRetryComments}>
            Prøv igjen
          </Button>
        </div>
      ) : isCommentsPending ? (
        <div className="h-20 animate-pulse rounded-lg bg-gray-100 dark:bg-stone-800" />
      ) : threadsToShow.length === 0 ? (
        <Text className="text-muted-foreground">Ingen samtaler ennå.</Text>
      ) : (
        <div className="flex flex-col gap-2">
          {threadsToShow.map((thread) => (
            <InterestGroupCommentCard
              key={thread.comment.id}
              comment={thread.comment}
              replyCount={thread.replies.length}
              date={getThreadLastActivityDate(thread)}
              href={getInterestGroupCommentsUrl(interestGroup.slug, thread.comment.id)}
              bodyClassName="line-clamp-2"
            />
          ))}
        </div>
      )}
    </div>
  )
}
