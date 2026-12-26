import type { InterestGroupComment, InterestGroupCommentThread } from "@dotkomonline/rpc/group"

export const INTEREST_GROUP_COMMENTS_REFETCH_INTERVAL_MS = 10_000

export function getInterestGroupCommentAuthorName(comment: InterestGroupComment): string {
  if (comment.author.name !== null && comment.author.name !== "") {
    return comment.author.name
  }

  return comment.author.username
}

export function getThreadLastActivityDate(thread: InterestGroupCommentThread): Date {
  return thread.replies.at(-1)?.createdAt ?? thread.comment.createdAt
}

export function findInterestGroupCommentThread(
  threads: InterestGroupCommentThread[],
  commentId: string
): InterestGroupCommentThread | undefined {
  return threads.find(
    (thread) => thread.comment.id === commentId || thread.replies.some((reply) => reply.id === commentId)
  )
}

export function findInterestGroupCommentInThreads(
  threads: InterestGroupCommentThread[],
  commentId: string
): InterestGroupComment | undefined {
  const thread = findInterestGroupCommentThread(threads, commentId)
  if (thread === undefined) {
    return undefined
  }

  if (thread.comment.id === commentId) {
    return thread.comment
  }

  return thread.replies.find((reply) => reply.id === commentId)
}
