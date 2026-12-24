"use client"

import { canManageCommitteeApplicationPeriod } from "@dotkomonline/rpc/committee-application-permissions"
import { useAuthorization } from "@admin/auth/authorization-context"
import { ResourceDetailError } from "@admin/components/ResourceDetailLayout/ResourceDetailError"
import {
  ResourceDetailLayout,
  type ResourceDetailNavItem,
} from "@admin/components/ResourceDetailLayout/ResourceDetailLayout"
import { breadcrumbPath, useBreadcrumbLabel } from "@admin/lib/breadcrumb-context"
import { IconCalendar, IconCalendarTime, IconListDetails, IconUserSquare } from "@tabler/icons-react"
import { useParams, useRouter } from "next/navigation"
import type { PropsWithChildren } from "react"
import { useDeleteApplicationPeriodMutation } from "../mutations"
import { useApplicationPeriodGetQuery } from "../queries"
import { ApplicationContext } from "./provider"

export default function ApplicationDetailsLayout({ children }: PropsWithChildren) {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data, isLoading, isError, error } = useApplicationPeriodGetQuery(id)
  const remove = useDeleteApplicationPeriodMutation()

  useBreadcrumbLabel(breadcrumbPath("opptak", id), data?.name ?? null)
  useBreadcrumbLabel(breadcrumbPath("opptak", id, "tilgjengelighet"), "Tilgjengelighet")
  useBreadcrumbLabel(breadcrumbPath("opptak", id, "intervjuer"), "Intervjuer")
  useBreadcrumbLabel(breadcrumbPath("opptak", id, "sokere"), "Søkere")

  const { subject } = useAuthorization()
  const isOrganizer = canManageCommitteeApplicationPeriod(subject, data?.organizerIds ?? [])

  if (isLoading) {
    return null
  }

  if (isError || data === undefined) {
    return (
      <ResourceDetailError
        backHref="/admin/opptak"
        title="Feil ved henting av opptak"
        message={error?.message ?? "Fant ikke opptaket"}
      />
    )
  }

  const basePath = `/admin/opptak/${id}`
  const isScheduleHidden = !isOrganizer && data.interviewsPublishedAt === null
  const disabledReason = "Intervjuene er ikke publisert ennå"

  const navItems: ResourceDetailNavItem[] = [
    {
      href: basePath,
      label: "Info",
      icon: IconListDetails,
    },
    {
      href: `${basePath}/tilgjengelighet`,
      label: "Tilgjengelighet",
      icon: IconCalendar,
      match: "prefix",
    },
    {
      href: `${basePath}/sokere`,
      label: "Søkere",
      icon: IconUserSquare,
      match: "prefix",
      disabled: isScheduleHidden,
      disabledReason,
    },
    {
      href: `${basePath}/intervjuer`,
      label: "Intervjuer",
      icon: IconCalendarTime,
      match: "prefix",
      disabled: isScheduleHidden,
      disabledReason,
    },
  ]

  return (
    <ResourceDetailLayout
      title={data.name}
      copyIds={[{ value: data.id }]}
      backHref="/admin/opptak"
      navItems={navItems}
      onDelete={() => {
        remove.mutate(
          { applicationPeriodId: data.id },
          {
            onSuccess: () => {
              router.replace("/admin/opptak")
            },
          }
        )
      }}
      deleteConfirmTitle={`Er du sikker på at du vil slette ${data.name}?`}
      missingDeletePermission={
        isOrganizer
          ? undefined
          : "Du har ikke tilgang til å slette opptak. Kontakt dotkom dersom du mener dette er en feil."
      }
    >
      <ApplicationContext.Provider value={{ application: data, isOrganizer }}>{children}</ApplicationContext.Provider>
    </ResourceDetailLayout>
  )
}
