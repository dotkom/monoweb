import { useAuthorization } from "@admin/auth/authorization-context"
import { FieldShell } from "@/components/forms/FieldShell"
import { UserSearch } from "@admin/brukere/components/UserSearch"
import { useTRPC } from "@/utils/trpc/client"
import { useQuery } from "@tanstack/react-query"
import { useGroupAllQuery } from "@admin/grupper/queries"
import { CheckboxField } from "@/components/forms/CheckboxField"
import { DateTimePickerField } from "@/components/forms/DateTimePickerField"
import { Form } from "@/components/forms/Form"
import { MultiSelectField } from "@/components/forms/MultiSelectField"
import { TextField } from "@/components/forms/TextField"
import { getGroupDisplayName } from "@dotkomonline/rpc/group"
import { Button } from "@dotkomonline/ui"
import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useMemo, useRef } from "react"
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
  otherOrganizerId: null,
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

  const form = useForm<FormValidationResult>({
    resolver: zodResolver(FormValidationSchema),
    defaultValues: { ...DEFAULT_VALUES, ...defaultValues },
    disabled: isFormDisabled,
  })

  const otherOrganizerId = form.watch("otherOrganizerId")
  const { data: otherOrganizer } = useQuery(
    trpc.user.get.queryOptions(otherOrganizerId ?? "", {
      enabled: isCommitteeMember && otherOrganizerId != null && otherOrganizerId !== "",
    })
  )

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

  return (
    <Form form={form} onSubmit={onSubmit}>
      {isCommitteeMember ? (
        <FieldShell
          id="otherOrganizerId"
          label="Medansvarlig for opptaket"
          description="Dere kan begge lese søknadene og publisere intervjuene."
          error={form.formState.errors.otherOrganizerId?.message}
        >
          {otherOrganizerId == null ? (
            <UserSearch
              id="otherOrganizerId"
              disabled={isFormDisabled}
              excludeUserIds={[subject]}
              onSubmit={(user) =>
                form.setValue("otherOrganizerId", user.id, { shouldValidate: true, shouldDirty: true })
              }
            />
          ) : (
            <div className="flex items-center gap-2">
              <span>{otherOrganizer?.name ?? otherOrganizer?.username ?? otherOrganizerId}</span>
              <Button
                id="otherOrganizerId"
                type="button"
                variant="outline"
                disabled={isFormDisabled}
                onClick={() => form.setValue("otherOrganizerId", null, { shouldValidate: true, shouldDirty: true })}
              >
                Endre
              </Button>
            </div>
          )}
        </FieldShell>
      ) : (
        <TextField control={form.control} name="otherOrganizerId" label="Bruker-ID for medansvarlig" />
      )}

      <TextField
        control={form.control}
        name="name"
        label="Navn"
        placeholder="Opptak 2026"
        required
        disabled={isPublished}
      />

      <DateTimePickerField
        control={form.control}
        name="applicationsOpenAt"
        label="Søknadsstart"
        description="Når søknadsskjemaet åpner."
        placeholder="Velg søknadsstart"
        required
        disabled={isPublished}
      />
      <DateTimePickerField
        control={form.control}
        name="applicationsCloseAt"
        label="Søknadsslutt"
        description="Når søknadsskjemaet stenger."
        placeholder="Velg søknadsslutt"
        required
        disabled={isPublished}
      />

      <DateTimePickerField
        control={form.control}
        name="interviewsStartDate"
        label="Intervjustart"
        description="Første dagen det kan settes opp intervjuer."
        placeholder="Velg intervjustart"
        withTime={false}
        required
        disabled={isPublished}
      />
      <DateTimePickerField
        control={form.control}
        name="interviewsEndDate"
        label="Intervjuslutt"
        description="Siste dagen det kan settes opp intervjuer."
        placeholder="Velg intervjuslutt"
        withTime={false}
        required
        disabled={isPublished}
      />

      <TextField
        control={form.control}
        name="interviewsStartTime"
        type="time"
        label="Tidligste intervjustart"
        description="Tidligste klokkeslett hver dag, i norsk tid."
        required
        disabled={isPublished}
      />
      <TextField
        control={form.control}
        name="interviewsEndTime"
        type="time"
        label="Seneste intervjuslutt"
        description="Alle intervjuer må være ferdige innen dette klokkeslettet, i norsk tid."
        required
        disabled={isPublished}
      />
      <MultiSelectField
        control={form.control}
        name="committeeGroups"
        label="Komitéer"
        description="Komitéer som deltar i opptaket. Alle komitéer er valgt som standard."
        placeholder="Velg komitéer"
        options={committeeOptions}
        required
        disabled={isPublished}
      />

      <MultiSelectField
        control={form.control}
        name="nodeAndAssociatedGroups"
        label="Nodekomitéer og assosierte grupper"
        description="Nodekomitéer og assosierte grupper som deltar i opptaket."
        placeholder="Velg nodekomitéer og assosierte grupper"
        options={nodeAndAssociatedOptions}
        disabled={isPublished}
      />

      <CheckboxField
        control={form.control}
        name="isDraft"
        label="Utkast"
        description="Utkast er ikke synlige for søkere."
        disabled={isPublished}
      />

      <CheckboxField
        control={form.control}
        name="isAcceptingApplications"
        label="Aktivt"
        description="Inaktive opptak tar ikke imot nye søknader. Dette har ingen effekt på utkast."
        disabled={isPublished}
      />

      <Button type="submit" variant="default" className="w-fit" disabled={isFormDisabled}>
        {submitLabel}
      </Button>
    </Form>
  )
}
