import { getServerSession } from "@/auth"
import { server } from "@/utils/trpc/server"
import {
  createGroupPageUrl,
  getGroupDisplayName,
  GroupTypeSchema,
  type InterestGroupCommentThread,
} from "@dotkomonline/rpc/group"
import { richTextToPlainText } from "@dotkomonline/utils"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import {
  getFutureSidequestsQuery,
  getPastSidequestsQuery,
  getSidequestListNow,
} from "../../sidequests/sidequest-list-query"
import { InterestGroupPage } from "../components/InterestGroupPage"

interface InterestGroupPageProps {
  params: Promise<{ slug: string }>
}

const Page = async ({ params }: InterestGroupPageProps) => {
  const { slug } = await params
  const group = await server.group.find.query(slug)

  if (group == null || group.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
    notFound()
  }

  const now = getSidequestListNow()

  const [session, members, futureSidequests, pastSidequests, futureEvents, pastEvents] = await Promise.all([
    getServerSession(),
    server.group.getMembers.query(slug),
    server.sidequest.findMany.query(getFutureSidequestsQuery(now, [slug])),
    server.sidequest.findMany.query(getPastSidequestsQuery(now, [slug])),
    server.event.allSummaries.query({
      filter: {
        byOrganizingGroup: [slug],
        byEndDate: { max: null, min: now },
        orderBy: "asc",
      },
    }),
    server.event.allSummaries.query({
      filter: {
        byOrganizingGroup: [slug],
        byEndDate: { max: now, min: null },
        orderBy: "desc",
      },
    }),
  ])

  let initialComments: InterestGroupCommentThread[] | undefined

  if (session !== null) {
    try {
      initialComments = await server.group.findManyInterestGroupComments.query(slug)
    } catch {
      initialComments = undefined
    }
  }

  return (
    <InterestGroupPage
      interestGroup={group}
      userId={session?.sub}
      initialMembers={members}
      initialComments={initialComments}
      initialFutureSidequests={futureSidequests}
      initialPastSidequests={pastSidequests}
      futureEvents={futureEvents.items}
      pastEvents={pastEvents.items}
      now={now}
    />
  )
}

export async function generateMetadata({ params }: Pick<InterestGroupPageProps, "params">): Promise<Metadata> {
  const { slug } = await params

  const group = await server.group.find.query(slug)

  if (group == null || group.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
    return {
      title: "Interessegruppen ikke funnet | Linjeforeningen Online",
      description: "Interessegruppen finnes ikke eller er slettet.",
    }
  }

  const name = getGroupDisplayName(group)
  const description = richTextToPlainText(
    group.shortDescription !== null && group.shortDescription !== "" ? group.shortDescription : group.description
  )
  const groupPageUrl = createGroupPageUrl(group)

  return {
    title: name,
    description,
    openGraph: {
      title: name,
      description,
      url: groupPageUrl,
      siteName: "Linjeforeningen Online",
      images:
        group.imageUrl !== null && group.imageUrl !== ""
          ? [
              {
                url: group.imageUrl,
                alt: `Logo for ${name}`,
              },
            ]
          : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: name,
      description,
      images: group.imageUrl !== null && group.imageUrl !== "" ? [group.imageUrl] : undefined,
    },
  }
}

export default Page
