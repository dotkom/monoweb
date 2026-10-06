import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getServerAccessToken } from "@/lib/server-access-token"
import { createServerClientWithAccessToken, server } from "@/utils/trpc/server"
import { ApplicationFlow } from "../ApplicationFlow"

export const metadata: Metadata = { title: "Rediger søknad | Online" }

const EditApplicationPage = async () => {
  const accessToken = await getServerAccessToken()

  if (accessToken === null) {
    redirect("/auth/login?returnTo=%2Fopptak%2Frediger")
  }

  const applicationPeriod = await server.committeeApplication.findOpenPeriod.query()

  if (applicationPeriod === null) {
    redirect("/opptak/intervjuer")
  }

  const client = createServerClientWithAccessToken(accessToken)
  const application = await client.committeeApplication.findMyApplication.query({
    applicationPeriodId: applicationPeriod.id,
  })

  if (application === null) {
    redirect("/opptak")
  }

  const canEdit = application.interviewsPublishedAt === null && application.applicationsCloseAt > new Date()

  if (!canEdit) {
    redirect("/opptak/intervjuer")
  }

  return <ApplicationFlow applicationPeriod={applicationPeriod} application={application} />
}

export default EditApplicationPage
