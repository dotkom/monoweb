import { useAuthorization } from "@admin/auth/authorization-context"
import { useTRPC } from "@admin/lib/trpc-client"
import { tz } from "@date-fns/tz"
import { createGroupPageUrl, getGroupDisplayName } from "@dotkomonline/rpc/group"
import { canListUsers } from "@dotkomonline/rpc/user-permissions"
import type { MentionItem } from "@dotkomonline/ui"
import { createEventPageUrl, createUserProfileUrl } from "@dotkomonline/utils"
import { useQueryClient } from "@tanstack/react-query"
import { formatDate, isThisYear } from "date-fns"

const RESULT_LIMIT = 5

export function useMentionSearch() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const authorization = useAuthorization()

  return async (query: string): Promise<MentionItem[]> => {
    if (query.length === 0) {
      return []
    }

    const userSearch = trpc.user.all.queryOptions({
      filter: {
        byName: query,
        byUsername: query,
      },
      take: RESULT_LIMIT,
    })

    const eventSearch = trpc.event.allSummaries.queryOptions({
      filter: {
        bySearchTerm: query,
        byStatus: ["PUBLIC"],
        byVisibility: ["PUBLIC"],
      },
      take: RESULT_LIMIT,
    })

    // We have so few groups that we just fetch them all
    const [users, groups, events] = await Promise.all([
      canListUsers(authorization) ? queryClient.query(userSearch) : undefined,
      queryClient.query({ ...trpc.group.all.queryOptions(), staleTime: 60_000 }),
      queryClient.query(eventSearch),
    ])

    const searchTerm = query.toLocaleLowerCase("nb-NO")

    const matchingGroups = groups.filter((group) => {
      const names = [group.slug, group.name, group.abbreviation]

      return names.some((name) => name?.toLocaleLowerCase("nb-NO").includes(searchTerm))
    })

    const userItems = (users?.items ?? []).map(
      (user): MentionItem => ({
        kind: "user",
        id: user.id,
        label: user.name ?? user.username,
        href: createUserProfileUrl(user.username),
        detail: user.username,
      })
    )

    // We slice here so it's the same limit for all kinds, since we fetch all the groups
    const groupItems = matchingGroups.slice(0, RESULT_LIMIT).map(
      (group): MentionItem => ({
        kind: "group",
        id: group.slug,
        label: getGroupDisplayName(group),
        href: createGroupPageUrl(group),
      })
    )

    const eventItems = events.items.map(
      ({ event }): MentionItem => ({
        kind: "event",
        id: event.id,
        label: event.title,
        href: createEventPageUrl(event.id, event.title),
        detail: formatDate(
          event.start,
          isThisYear(event.start, { in: tz("Europe/Oslo") }) ? "dd. MMM" : "dd. MMM yyyy",
          { in: tz("Europe/Oslo") }
        ),
      })
    )

    return [...userItems, ...groupItems, ...eventItems]
  }
}
