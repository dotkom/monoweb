"use client"

import { FieldShell } from "@/components/forms/FieldShell"
import { useTRPC } from "@/utils/trpc/client"
import { formatUserLabel, UserSearch } from "@admin/brukere/components/UserSearch"
import type { User } from "@dotkomonline/rpc/user"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  FieldDescription,
  FieldLegend,
  FieldSet,
} from "@dotkomonline/ui"
import { useQueries } from "@tanstack/react-query"
import { useState } from "react"
import type { UseFormReturn } from "react-hook-form"
import type { ApplicationPeriodFormValues } from "../validation"
import { UnsavedFormChangeNotice } from "./UnsavedFormChangeNotice"

function organizerDisplayName(user: User | undefined, userId: string) {
  if (user === undefined) {
    return userId
  }

  return formatUserLabel(user)
}

interface ApplicationPeriodOrganizersFieldProps {
  form: UseFormReturn<ApplicationPeriodFormValues>
  subject: string
  isCommitteeMember: boolean
  disabled: boolean
}

export function ApplicationPeriodOrganizersField({
  form,
  subject,
  isCommitteeMember,
  disabled,
}: ApplicationPeriodOrganizersFieldProps) {
  const trpc = useTRPC()
  const organizerIds = form.watch("organizerIds")
  const [isRemovingSelf, setIsRemovingSelf] = useState(false)
  const canRemoveOrganizer = organizerIds.length > 1
  const hasUnsavedOrganizerChange = form.formState.dirtyFields.organizerIds !== undefined

  const organizerQueries = useQueries({
    queries: organizerIds.map((userId) => ({
      ...trpc.user.get.queryOptions(userId),
      enabled: isCommitteeMember && userId !== "",
    })),
  })

  function setOrganizerIds(nextOrganizerIds: string[]) {
    form.setValue("organizerIds", nextOrganizerIds, { shouldValidate: true, shouldDirty: true })
  }

  function removeOrganizer(userId: string) {
    if (!canRemoveOrganizer) {
      return
    }

    setOrganizerIds(organizerIds.filter((organizerId) => organizerId !== userId))
  }

  return (
    <FieldSet className="gap-3 rounded-xl border border-border bg-muted/20 p-4">
      <FieldLegend className="mb-0">Ansvarlige for opptaket</FieldLegend>
      <FieldDescription className="-mt-2 mb-2">
        Ansvarlige kan lese søknadene, fordele intervjuer og publisere opptaket. Hvis du fjerner deg selv, mister du
        tilgangen til å styre opptaket.
      </FieldDescription>

      <FieldShell
        id="organizerIds"
        label="Ansvarlige"
        description="Minst én person må være ansvarlig."
        error={form.formState.errors.organizerIds?.message}
        className="gap-1"
      >
        <ul className="flex flex-col gap-2">
          {organizerIds.map((userId, index) => (
            <li key={userId} className="flex flex-wrap items-center gap-2">
              <span className="text-sm">
                {organizerDisplayName(organizerQueries[index]?.data, userId)}
                {userId === subject ? " (deg)" : ""}
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={disabled || !canRemoveOrganizer}
                onClick={() => {
                  if (userId === subject) {
                    setIsRemovingSelf(true)
                    return
                  }

                  removeOrganizer(userId)
                }}
              >
                Fjern
              </Button>
            </li>
          ))}
        </ul>

        {isCommitteeMember && (
          <UserSearch
            id="organizerIds"
            disabled={disabled}
            excludeUserIds={organizerIds}
            placeholder="Legg til ansvarlig"
            onSubmit={(user) => {
              if (organizerIds.includes(user.id)) {
                return
              }

              setOrganizerIds([...organizerIds, user.id])
            }}
            className="max-w-md"
          />
        )}
      </FieldShell>

      <UnsavedFormChangeNotice isVisible={hasUnsavedOrganizerChange && !disabled} />

      <AlertDialog
        open={isRemovingSelf}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setIsRemovingSelf(false)
          }
        }}
      >
        <AlertDialogContent size="md">
          <AlertDialogHeader>
            <AlertDialogTitle>Fjerne deg selv som ansvarlig?</AlertDialogTitle>
            <AlertDialogDescription>
              Du mister tilgangen til å styre opptaket. En administrator kan legge deg til igjen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel variant="secondary">Avbryt</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              destructive
              onClick={() => {
                removeOrganizer(subject)
                setIsRemovingSelf(false)
              }}
            >
              Fjern meg
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FieldSet>
  )
}
