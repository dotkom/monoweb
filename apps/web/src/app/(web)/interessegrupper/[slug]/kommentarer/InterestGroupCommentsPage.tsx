"use client"

import { useTRPC } from "@/utils/trpc/client"
import { useFullPathname } from "@/utils/use-full-pathname"
import { useUser } from "@auth0/nextjs-auth0/client"
import type { Group } from "@dotkomonline/rpc/group"
import { getInterestGroupCommentsUrl } from "@dotkomonline/rpc/group"
import type { UserId } from "@dotkomonline/rpc/user"
import { Button, cn, Text, toast } from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { IconArrowLeft, IconMessage, IconPlus, IconUserPlus } from "@tabler/icons-react"
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { redirect, useParams, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { useInterestGroupView } from "../../use-interest-group-view"
import { InterestGroupCommentCard } from "../components/InterestGroupCommentCard"
import { InterestGroupCommentInput } from "../components/InterestGroupCommentInput"
import {
  findInterestGroupCommentInThreads,
  findInterestGroupCommentThread,
  getInterestGroupCommentAuthorName,
  getThreadLastActivityDate,
  INTEREST_GROUP_COMMENTS_REFETCH_INTERVAL_MS,
} from "../components/interest-group-comment-utils"

interface Props {
  interestGroup: Group
  userId: UserId
}

export const InterestGroupCommentsPage = ({ interestGroup, userId }: Props) => {
  const trpc = useTRPC()
  const router = useRouter()
  const queryClient = useQueryClient()
  const fullPathname = useFullPathname()
  const { user: sessionUser, isLoading: isSessionLoading } = useUser()
  const params = useParams<{ commentId?: string }>()
  const commentId = typeof params.commentId === "string" ? params.commentId : undefined
  const hasSelection = commentId !== undefined
  const [isNewThread, setIsNewThread] = useState(false)
  const isThreadVisible = hasSelection || isNewThread
  const threadScrollerRef = useRef<HTMLDivElement>(null)
  const commentInputRef = useRef<HTMLTextAreaElement>(null)

  const [commentsQuery, membersQuery] = useQueries({
    queries: [
      {
        ...trpc.group.findManyInterestGroupComments.queryOptions(interestGroup.slug),
        refetchInterval: INTEREST_GROUP_COMMENTS_REFETCH_INTERVAL_MS,
      },
      trpc.group.getMembers.queryOptions(interestGroup.slug),
    ],
  })
  const threads = commentsQuery.data ?? []

  const view = useInterestGroupView({ interestGroup, groupMembers: membersQuery.data, initialUserId: userId })
  const selectedThread = commentId === undefined ? undefined : findInterestGroupCommentThread(threads, commentId)
  const selectedComment = commentId === undefined ? undefined : findInterestGroupCommentInThreads(threads, commentId)
  const replyCount = selectedThread?.replies.length ?? 0
  const isUnknownSelection =
    hasSelection && !commentsQuery.isPending && selectedComment === undefined && commentsQuery.isError === false

  const createCommentMutation = useMutation(
    trpc.group.createInterestGroupComment.mutationOptions({
      onSuccess: async (comment, input) => {
        await queryClient.invalidateQueries({
          queryKey: trpc.group.findManyInterestGroupComments.queryKey(interestGroup.slug),
        })

        if (input.data.parentId === null || input.data.parentId === undefined) {
          setIsNewThread(false)
          router.push(getInterestGroupCommentsUrl(interestGroup.slug, comment.id))
        }
      },
      onError: () => {
        toast.add({
          type: "error",
          title: "Kunne ikke publisere meldingen",
          description: "Prøv igjen om litt.",
        })
      },
    })
  )

  const handleCreateComment = async (body: string) => {
    if (hasSelection && selectedThread === undefined) {
      toast.add({
        type: "error",
        title: "Kunne ikke publisere meldingen",
        description: "Prøv igjen om litt.",
      })
      throw new Error("Fant ikke samtalen")
    }

    await createCommentMutation.mutateAsync({
      interestGroupId: interestGroup.slug,
      data: {
        body,
        parentId: selectedThread?.comment.id ?? null,
      },
    })
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: we want to scroll to the bottom of the thread when the commentId changes
  useEffect(() => {
    const threadScroller = threadScrollerRef.current
    if (threadScroller === null) {
      return
    }

    if (threadScroller.scrollHeight > threadScroller.clientHeight) {
      threadScroller.scrollTop = threadScroller.scrollHeight
    }
  }, [commentId, replyCount])

  const selectedParentId = selectedComment?.parentId ?? null

  useEffect(() => {
    if (commentId === undefined || selectedParentId === null) {
      return
    }

    router.replace(getInterestGroupCommentsUrl(interestGroup.slug, selectedParentId))
  }, [commentId, interestGroup.slug, router, selectedParentId])

  if (!isSessionLoading && sessionUser === null) {
    redirect(createAuthorizeUrl({ returnTo: fullPathname }))
  }

  const isNewConversation = !hasSelection
  const isLoggedIn = isSessionLoading || sessionUser !== null || view.isLoggedIn
  const isCommentAccessPending =
    membersQuery.isPending || view.isAuthLoading || (!view.isMember && view.isAuthorizationPending)
  const shouldShowNewConversationGate = isNewConversation && !isCommentAccessPending && !view.canComment
  const isSelectedThreadPending = hasSelection && commentsQuery.isPending
  const threadTitle = isUnknownSelection ? "Fant ikke samtalen" : isNewConversation ? "Ny samtale" : "Samtale"

  return (
    <div
      className={cn(
        "flex flex-col",
        "md:h-[calc(100dvh-var(--navbar-height)-10rem)] md:flex-row md:overflow-hidden",
        "rounded-lg border border-gray-200 dark:border-stone-700"
      )}
    >
      <div
        className={cn(
          "flex min-h-0 flex-col",
          "md:w-86 md:shrink-0 md:border-r md:border-gray-200 dark:md:border-stone-700",
          isThreadVisible && "max-md:hidden"
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 flex-row items-center justify-between gap-2 px-4",
            "border-b border-gray-200 dark:border-stone-700"
          )}
        >
          <Text className="text-sm font-medium tabular-nums">
            {commentsQuery.isPending ? (
              <span className="inline-block h-4 w-16 animate-pulse rounded bg-gray-200 align-middle dark:bg-stone-700" />
            ) : (
              <>
                {threads.length} {threads.length === 1 ? "samtale" : "samtaler"}
              </>
            )}
          </Text>
          <Button
            element={Link}
            variant="outline"
            size="sm"
            className="w-fit"
            icon={<IconPlus className="size-3.5" />}
            href={getInterestGroupCommentsUrl(interestGroup.slug)}
            onClick={() => {
              flushSync(() => {
                setIsNewThread(true)
              })
              commentInputRef.current?.focus()
            }}
          >
            Ny samtale
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {commentsQuery.isPending ? (
            <CommentListSkeleton />
          ) : commentsQuery.isError ? (
            <div className="flex flex-col items-center gap-3 px-4 py-8">
              <Text className="text-center text-sm text-muted-foreground">Samtalene kunne ikke lastes inn.</Text>
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => {
                  void commentsQuery.refetch()
                }}
              >
                Prøv igjen
              </Button>
            </div>
          ) : threads.length === 0 ? (
            <Text className="px-4 py-8 text-center text-sm text-muted-foreground">Ingen samtaler ennå.</Text>
          ) : (
            threads.map((thread) => (
              <InterestGroupCommentCard
                key={thread.comment.id}
                comment={thread.comment}
                replyCount={thread.replies.length}
                date={getThreadLastActivityDate(thread)}
                variant="row"
                isSelected={thread.comment.id === selectedThread?.comment.id}
                href={getInterestGroupCommentsUrl(interestGroup.slug, thread.comment.id)}
                className={cn("border-b border-b-gray-200 dark:border-b-stone-700", "last:border-b-0")}
                bodyClassName="line-clamp-4"
              />
            ))
          )}
        </div>
      </div>

      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col",
          !isThreadVisible && "max-md:hidden",
          isThreadVisible && "max-md:min-h-[calc(100dvh-var(--navbar-height)-14rem)]"
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 flex-row items-center gap-2 px-4",
            "border-b border-gray-200 dark:border-stone-700"
          )}
        >
          <Button
            element={Link}
            href={getInterestGroupCommentsUrl(interestGroup.slug)}
            variant="ghost"
            size="sm"
            icon={<IconArrowLeft className="size-4" />}
            className="w-fit md:hidden"
            onClick={() => {
              setIsNewThread(false)
            }}
          >
            Tilbake
          </Button>
          <Text className="text-sm font-medium">{threadTitle}</Text>
          {selectedThread !== undefined && (
            <Text className="text-xs text-muted-foreground">
              Startet av {getInterestGroupCommentAuthorName(selectedThread.comment)}
            </Text>
          )}
        </div>

        {shouldShowNewConversationGate ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
            <IconMessage className="size-10 text-muted-foreground" strokeWidth={1.5} />
            <div className="flex flex-col gap-1.5">
              <Text className="text-base font-medium">Bli medlem for å skrive</Text>
              <Text className="text-sm text-muted-foreground">
                Du kan lese samtalene, men du må være medlem for å skrive.
              </Text>
            </div>
            <Button
              variant="default"
              className="w-fit"
              icon={<IconUserPlus className="size-4" />}
              disabled={view.isMembershipPending}
              onClick={() => {
                view.toggleMembership(interestGroup)
              }}
            >
              Bli medlem
            </Button>
          </div>
        ) : isUnknownSelection ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
            <div className="flex flex-col gap-1.5">
              <Text className="text-base font-medium">Fant ikke samtalen</Text>
              <Text className="text-sm text-muted-foreground">
                Samtalen finnes ikke lenger, eller lenken er ugyldig.
              </Text>
            </div>
            <Button element={Link} href={getInterestGroupCommentsUrl(interestGroup.slug)} variant="outline">
              Tilbake til samtalene
            </Button>
          </div>
        ) : commentsQuery.isError ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-10">
            <Text className="text-sm text-muted-foreground">Samtalene kunne ikke lastes inn.</Text>
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => {
                void commentsQuery.refetch()
              }}
            >
              Prøv igjen
            </Button>
          </div>
        ) : (
          <>
            <div ref={threadScrollerRef} className={cn("min-h-0 flex-1 overflow-y-auto", "max-md:overflow-visible")}>
              {commentsQuery.isPending ? (
                <CommentListSkeleton />
              ) : selectedThread !== undefined ? (
                <>
                  <InterestGroupCommentCard comment={selectedThread.comment} variant="row" />

                  {selectedThread.replies.length > 0 && (
                    <div className="flex items-center gap-3 px-4 py-3">
                      <div className="h-px flex-1 bg-gray-200 dark:bg-stone-700" />
                      <Text className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {selectedThread.replies.length} svar
                      </Text>
                      <div className="h-px flex-1 bg-gray-200 dark:bg-stone-700" />
                    </div>
                  )}

                  {selectedThread.replies.map((reply) => (
                    <InterestGroupCommentCard key={reply.id} comment={reply} variant="row" />
                  ))}
                </>
              ) : (
                <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                  <Text className="text-base font-medium">Ny samtale</Text>
                  <Text className="text-sm text-muted-foreground">Skriv en melding for å starte samtalen.</Text>
                </div>
              )}
            </div>

            {!isUnknownSelection && !isSelectedThreadPending && (
              <InterestGroupCommentInput
                key={selectedThread?.comment.id ?? "new"}
                user={view.user}
                isLoggedIn={isLoggedIn}
                canComment={view.canComment}
                isCommentAccessPending={isCommentAccessPending}
                placeholder={isNewConversation ? "Start en samtale…" : "Skriv et svar…"}
                ref={commentInputRef}
                autoFocus={isNewConversation}
                className={cn("shrink-0 rounded-none border-0 border-t", "max-md:sticky max-md:bottom-0 max-md:z-10")}
                onSubmit={handleCreateComment}
                onJoin={() => {
                  view.toggleMembership(interestGroup)
                }}
                isPending={createCommentMutation.isPending}
                isJoinPending={view.isMembershipPending}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}

const CommentSkeleton = () => {
  return (
    <div className="h-20 animate-pulse border-b border-gray-200 bg-gray-100 dark:border-stone-700 dark:bg-stone-800" />
  )
}

const CommentListSkeleton = () => {
  return (
    <div className="flex flex-col">
      <CommentSkeleton />
      <CommentSkeleton />
      <CommentSkeleton />
    </div>
  )
}
