"use client"

import { CheckboxField } from "@/components/forms/CheckboxField"
import { DateTimePickerField } from "@/components/forms/DateTimePickerField"
import { Form } from "@/components/forms/Form"
import { MultiSelectField } from "@/components/forms/MultiSelectField"
import { TextField } from "@/components/forms/TextField"
import { useAuthorization } from "@admin/auth/authorization-context"
import { useGroupAllQuery } from "@admin/grupper/queries"
import { getGroupDisplayName, GroupTypeSchema } from "@dotkomonline/rpc/group"
import { Button, FieldSeparator } from "@dotkomonline/ui"
import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { ApplicationPeriodExtraRepresentativesField } from "./components/ApplicationPeriodExtraRepresentativesField"
import { ApplicationPeriodOrganizersField } from "./components/ApplicationPeriodOrganizersField"
import {
  ApplicationPeriodFormSchema,
  type ApplicationPeriodFormValues,
  validateApplicationPeriodWrite,
} from "./validation"

const FormValidationSchema = ApplicationPeriodFormSchema.superRefine((data, ctx) => {
  const issues = validateApplicationPeriodWrite(data)
  for (const issue of issues) {
    ctx.addIssue({ code: "custom", message: issue.message, path: issue.path })
  }
})

const DEFAULT_VALUES: ApplicationPeriodFormValues = {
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
  representativesByGroupId: {},
}

interface ApplicationWriteFormProps {
  onSubmit(data: ApplicationPeriodFormValues): void
  defaultValues?: Partial<ApplicationPeriodFormValues>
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
  const isFormDisabled = disabled === true
  const arePeriodFieldsDisabled = isFormDisabled || isPublished

  const form = useForm<ApplicationPeriodFormValues>({
    resolver: zodResolver(FormValidationSchema),
    defaultValues: { ...DEFAULT_VALUES, organizerIds: [subject], ...defaultValues },
    disabled: isFormDisabled,
  })

  const committeeGroups = form.watch("committeeGroups")
  const nodeAndAssociatedGroups = form.watch("nodeAndAssociatedGroups")
  const selectedGroupIds = useMemo(
    () => [...committeeGroups, ...nodeAndAssociatedGroups],
    [committeeGroups, nodeAndAssociatedGroups]
  )
  const hasPreselectedCommittees = useRef(defaultValues.committeeGroups !== undefined)
  const [representativeErrorRevealCount, setRepresentativeErrorRevealCount] = useState(0)

  const committeeOptions = useMemo(
    () =>
      groups
        .filter((group) => group.type === GroupTypeSchema.enum.COMMITTEE)
        .map((group) => ({ value: group.slug, label: getGroupDisplayName(group) })),
    [groups]
  )

  const nodeAndAssociatedOptions = useMemo(
    () =>
      groups
        .filter(
          (group) =>
            group.type === GroupTypeSchema.enum.NODE_COMMITTEE || group.type === GroupTypeSchema.enum.ASSOCIATED
        )
        .map((group) => ({ value: group.slug, label: getGroupDisplayName(group) })),
    [groups]
  )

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
    <Form
      form={form}
      onSubmit={onSubmit}
      onInvalid={(errors) => {
        if (errors.representativesByGroupId === undefined) {
          return
        }

        setRepresentativeErrorRevealCount((count) => count + 1)
      }}
    >
      <ApplicationPeriodOrganizersField
        form={form}
        subject={subject}
        isCommitteeMember={isCommitteeMember}
        disabled={isFormDisabled}
      />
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

      <ApplicationPeriodExtraRepresentativesField
        form={form}
        groups={groups}
        selectedGroupIds={selectedGroupIds}
        disabled={arePeriodFieldsDisabled}
        errorRevealCount={representativeErrorRevealCount}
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
    </Form>
  )
}
