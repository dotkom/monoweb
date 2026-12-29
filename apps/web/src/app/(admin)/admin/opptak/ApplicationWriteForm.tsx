import { useAuthorization } from "@admin/auth/authorization-context"
import { FieldShell } from "@/components/forms/FieldShell"
import { useTRPC } from "@/utils/trpc/client"
import { useQueries } from "@tanstack/react-query"
import { useGroupAllQuery } from "@admin/grupper/queries"
import { CheckboxField } from "@/components/forms/CheckboxField"
import { DateTimePickerField } from "@/components/forms/DateTimePickerField"
import { Form } from "@/components/forms/Form"
import { MultiSelectField } from "@/components/forms/MultiSelectField"
import { TextField } from "@/components/forms/TextField"
import { formatUserLabel, UserSearch } from "@admin/brukere/components/UserSearch"
import { getGroupDisplayName } from "@dotkomonline/rpc/group"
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
  FieldSeparator,
  FieldSet,
  Text,
} from "@dotkomonline/ui"
import { IconAlertCircle } from "@tabler/icons-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import type { z } from "zod"
import { ApplicationPeriodFormSchema, validateApplicationPeriodWrite } from "./validation"

const FormValidationSchema = ApplicationPeriodFormSchema.superRefine((data, ctx) => {
  const issues = validateApplicationPeriodWrite(data)
  for (const issue of issues) {
    ctx.addIssue({ code: "custom", message: issue.message, path: issue.path })
  }
})

type FormValidationResult = z.infer<typeof FormValidationSchema>

const DEFAULT_VALUES: FormValidationResult = {
  name: "",
  organizerIds: [],
  applicationsOpenAt: null,
  applicationsCloseAt: null,
  interviewsStartDate: null,
  interviewsEndDate: null,
  interviewsStartTime: "09:00",
  interviewsEndTime: "17:00",
  isDraft: true,
  isAcceptingApplications: true,
  committeeGroups: [],
  nodeAndAssociatedGroups: [],
}

function organizerDisplayName(user: User | undefined, userId: string) {
  if (user === undefined) {
    return userId
  }

  return formatUserLabel(user)
}

interface ApplicationWriteFormProps {
  onSubmit(data: FormValidationResult): void
  defaultValues?: Partial<FormValidationResult>
  submitLabel?: string
  disabled?: boolean
  isPublished?: boolean
}

export const ApplicationWriteForm = ({
  onSubmit,
  defaultValues = {},
  disabled,
  isPublished = false,
  submitLabel = "Lagre",
}: ApplicationWriteFormProps) => {
  const { groups } = useGroupAllQuery()
  const { subject, isCommitteeMember } = useAuthorization()
  const trpc = useTRPC()

  const isFormDisabled = disabled === true
  const arePeriodFieldsDisabled = isFormDisabled || isPublished
  const areOrganizerFieldsDisabled = isFormDisabled

  const form = useForm<FormValidationResult>({
    resolver: zodResolver(FormValidationSchema),
    defaultValues: { ...DEFAULT_VALUES, organizerIds: [subject], ...defaultValues },
    disabled: isFormDisabled,
  })

  const organizerIds = form.watch("organizerIds")
  const [isRemovingSelf, setIsRemovingSelf] = useState(false)
  const organizerQueries = useQueries({
    queries: organizerIds.map((userId) => ({
      ...trpc.user.get.queryOptions(userId),
      enabled: isCommitteeMember && userId !== "",
    })),
  })

  const committeeOptions = useMemo(
    () =>
      groups
        .filter((group) => group.type === "COMMITTEE")
        .map((group) => ({ value: group.slug, label: getGroupDisplayName(group) })),
    [groups]
  )

  const nodeAndAssociatedOptions = useMemo(
    () =>
      groups
        .filter((group) => group.type === "NODE_COMMITTEE" || group.type === "ASSOCIATED")
        .map((group) => ({ value: group.slug, label: getGroupDisplayName(group) })),
    [groups]
  )

  const hasPreselectedCommittees = useRef(defaultValues.committeeGroups !== undefined)

  useEffect(() => {
    if (hasPreselectedCommittees.current || committeeOptions.length === 0) {
      return
    }

    hasPreselectedCommittees.current = true
    form.setValue(
      "committeeGroups",
      committeeOptions.map((option) => option.value)
    )
  }, [committeeOptions, form])

  const hasUnsavedOrganizerChange = form.formState.dirtyFields.organizerIds !== undefined
  const canRemoveOrganizer = organizerIds.length > 1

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
    <Form form={form} onSubmit={onSubmit}>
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
                  disabled={areOrganizerFieldsDisabled || !canRemoveOrganizer}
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
              disabled={areOrganizerFieldsDisabled}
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

        {hasUnsavedOrganizerChange && !areOrganizerFieldsDisabled && (
          <div className="flex items-center gap-1.5 text-yellow-700">
            <IconAlertCircle size={16} />
            <Text className="text-sm">Lagre nederst i skjemaet for at endringen skal tre i kraft.</Text>
          </div>
        )}
      </FieldSet>
      <FieldSeparator />

      <TextField
        control={form.control}
        name="name"
        label="Navn"
        placeholder="Opptak 2026"
        required
        disabled={arePeriodFieldsDisabled}
      />

      <DateTimePickerField
        control={form.control}
        name="applicationsOpenAt"
        label="Søknadsstart"
        description="Når søknadsskjemaet åpner."
        placeholder="Velg søknadsstart"
        required
        disabled={arePeriodFieldsDisabled}
      />
      <DateTimePickerField
        control={form.control}
        name="applicationsCloseAt"
        label="Søknadsslutt"
        description="Når søknadsskjemaet stenger."
        placeholder="Velg søknadsslutt"
        required
        disabled={arePeriodFieldsDisabled}
      />

      <DateTimePickerField
        control={form.control}
        name="interviewsStartDate"
        label="Intervjustart"
        description="Første dagen det kan settes opp intervjuer."
        placeholder="Velg intervjustart"
        withTime={false}
        required
        disabled={arePeriodFieldsDisabled}
      />
      <DateTimePickerField
        control={form.control}
        name="interviewsEndDate"
        label="Intervjuslutt"
        description="Siste dagen det kan settes opp intervjuer."
        placeholder="Velg intervjuslutt"
        withTime={false}
        required
        disabled={arePeriodFieldsDisabled}
      />

      <TextField
        control={form.control}
        name="interviewsStartTime"
        type="time"
        label="Tidligste intervjustart"
        description="Tidligste klokkeslett hver dag, i norsk tid."
        required
        disabled={arePeriodFieldsDisabled}
      />
      <TextField
        control={form.control}
        name="interviewsEndTime"
        type="time"
        label="Seneste intervjuslutt"
        description="Alle intervjuer må være ferdige innen dette klokkeslettet, i norsk tid."
        required
        disabled={arePeriodFieldsDisabled}
      />
      <MultiSelectField
        control={form.control}
        name="committeeGroups"
        label="Komitéer"
        description="Komitéer som deltar i opptaket. Alle komitéer er valgt som standard."
        placeholder="Velg komitéer"
        options={committeeOptions}
        required
        disabled={arePeriodFieldsDisabled}
      />

      <MultiSelectField
        control={form.control}
        name="nodeAndAssociatedGroups"
        label="Nodekomitéer og assosierte grupper"
        description="Nodekomitéer og assosierte grupper som deltar i opptaket."
        placeholder="Velg nodekomitéer og assosierte grupper"
        options={nodeAndAssociatedOptions}
        disabled={arePeriodFieldsDisabled}
      />

      <CheckboxField
        control={form.control}
        name="isDraft"
        label="Utkast"
        description="Utkast er ikke synlige for søkere."
        disabled={arePeriodFieldsDisabled}
      />

      <CheckboxField
        control={form.control}
        name="isAcceptingApplications"
        label="Aktivt"
        description="Inaktive opptak tar ikke imot nye søknader. Dette har ingen effekt på utkast."
        disabled={arePeriodFieldsDisabled}
      />

      <Button type="submit" variant="default" className="w-fit" disabled={isFormDisabled}>
        {submitLabel}
      </Button>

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
    </Form>
  )
}
