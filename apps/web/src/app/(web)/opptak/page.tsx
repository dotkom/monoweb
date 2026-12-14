import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Text, Title } from "@dotkomonline/ui"
import { getServerAccessToken } from "@/lib/server-access-token"
import { createServerClientWithAccessToken, server } from "@/utils/trpc/server"
import { ApplicationFlow } from "./ApplicationFlow"

export const metadata: Metadata = {
  title: "Komitéopptak | Online",
}

const ApplicationPage = async () => {
  const accessToken = await getServerAccessToken()
  const applicationPeriod = await server.committeeApplication.findOpenPeriod.query()

  if (accessToken !== null) {
    const client = createServerClientWithAccessToken(accessToken)
    const application = await client.committeeApplication.findMyApplication.query({
      applicationPeriodId: applicationPeriod?.id,
    })

    if (application !== null) {
      redirect("/opptak/intervjuer")
    }
  }

  if (applicationPeriod === null || applicationPeriod.groups.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-8">
        <Title element="h1" size="xl">
          Komitéopptak
        </Title>
        <Text>Det er ingen åpne komitéopptak akkurat nå.</Text>
      </div>
    )
  }

  if (accessToken === null) {
    redirect("/auth/login?returnTo=%2Fopptak")
  }

  return <ApplicationFlow applicationPeriod={applicationPeriod} />
}

export default ApplicationPage
