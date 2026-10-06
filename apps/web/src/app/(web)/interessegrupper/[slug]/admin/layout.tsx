import { getServerSession } from "@/auth"
import { server } from "@/utils/trpc/server"
import { createGroupPageUrl, getInterestGroupAdminUrl, GroupTypeSchema } from "@dotkomonline/rpc/group"
import { createAffiliationMap } from "@dotkomonline/rpc/permissions"
import { Button, Text, Title } from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { notFound, redirect } from "next/navigation"
import type { PropsWithChildren } from "react"
import { canAccessInterestGroupAdmin } from "../../can-access-interest-group-admin"
import { InterestGroupAdminProvider } from "./provider"

export default async function InterestGroupAdminLayout({
  children,
  params,
}: PropsWithChildren<{ params: Promise<{ slug: string }> }>) {
  const { slug } = await params
  const session = await getServerSession()

  if (session === null) {
    redirect(createAuthorizeUrl({ returnTo: getInterestGroupAdminUrl(slug) }))
  }

  const group = await server.group.find.query(slug)
  if (group === null || group.type !== GroupTypeSchema.enum.INTEREST_GROUP) {
    notFound()
  }

  const authorization = await server.user.getAuthorization.query()
  if (
    !canAccessInterestGroupAdmin({
      interestGroupId: group.slug,
      principal: { affiliations: createAffiliationMap(authorization.affiliations) },
    })
  ) {
    return (
      <div className="flex flex-col gap-4">
        <Title element="h1" className="text-2xl">
          Ingen tilgang
        </Title>
        <Text className="text-muted-foreground">Du har ikke tilgang til å administrere denne interessegruppen.</Text>
        <Button element="a" href={createGroupPageUrl(group)} className="w-fit">
          Tilbake til gruppen
        </Button>
      </div>
    )
  }

  return (
    <InterestGroupAdminProvider group={group} session={session}>
      {children}
    </InterestGroupAdminProvider>
  )
}
