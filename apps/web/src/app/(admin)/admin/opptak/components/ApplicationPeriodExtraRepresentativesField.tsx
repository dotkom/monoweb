"use client"

import { useTRPC } from "@/utils/trpc/client"
import { formatUserLabel } from "@admin/brukere/components/UserSearch"
import {
  findActiveGroupMembership,
  getGroupDisplayName,
  GroupRoleTypeEnum,
  type Group,
  type GroupMember,
} from "@dotkomonline/rpc/group"
import type { User } from "@dotkomonline/rpc/user"
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  FieldDescription,
  FieldLegend,
  FieldSet,
  Text,
} from "@dotkomonline/ui"
import { IconChevronDown } from "@tabler/icons-react"
import { useQueries, useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import type { UseFormReturn } from "react-hook-form"
import type { ApplicationPeriodFormValues } from "../validation"
import { UnsavedFormChangeNotice } from "./UnsavedFormChangeNotice"

function isCommitteeLeaderOrDeputy(member: GroupMember, groupId: string) {
  const membership = findActiveGroupMembership(member, groupId)

  if (membership === null) {
    return false
  }

  return membership.roles.some(
    (role) => role.type === GroupRoleTypeEnum.LEADER || role.type === GroupRoleTypeEnum.DEPUTY_LEADER
  )
}

interface ApplicationPeriodExtraRepresentativesFieldProps {
  form: UseFormReturn<ApplicationPeriodFormValues>
  groups: Group[]
  selectedGroupIds: string[]
  disabled: boolean
  errorRevealCount: number
}

export function ApplicationPeriodExtraRepresentativesField({
  form,
  groups,
  selectedGroupIds,
  disabled,
  errorRevealCount,
}: ApplicationPeriodExtraRepresentativesFieldProps) {
  const trpc = useTRPC()
  const sectionRef = useRef<HTMLFieldSetElement>(null)
  const representativesByGroupId = form.watch("representativesByGroupId")
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)
  const [shouldScrollIntoView, setShouldScrollIntoView] = useState(false)

  const extraUserIds = [...new Set(selectedGroupIds.flatMap((groupId) => representativesByGroupId[groupId] ?? []))]
  const extraUserQueries = useQueries({
    queries: extraUserIds.map((userId) => ({
      ...trpc.user.get.queryOptions(userId),
      enabled: userId !== "",
    })),
  })
  const extraUsersById = new Map(
    extraUserIds.flatMap((userId, index) => {
      const user = extraUserQueries[index]?.data

      if (user === undefined) {
        return []
      }

      return [[userId, user]] as const
    })
  )

  const membersQuery = useQuery({
    ...trpc.group.getMembers.queryOptions(selectedGroupId ?? ""),
    enabled: selectedGroupId !== null && selectedGroupId !== "",
  })
  const selectedGroupMembers = membersQuery.data === undefined ? [] : [...membersQuery.data.values()]
  const selectedGroupRepresentativeIds =
    selectedGroupId === null ? [] : (representativesByGroupId[selectedGroupId] ?? [])
  const availableMembers = selectedGroupMembers.filter((member) => {
    if (selectedGroupId === null) {
      return false
    }

    if (isCommitteeLeaderOrDeputy(member, selectedGroupId)) {
      return false
    }

    return !selectedGroupRepresentativeIds.includes(member.id)
  })

  const groupsWithExtras = selectedGroupIds.filter((groupId) => (representativesByGroupId[groupId] ?? []).length > 0)
  const extraRepresentativeCount = groupsWithExtras.reduce(
    (total, groupId) => total + (representativesByGroupId[groupId] ?? []).length,
    0
  )
  const committeeOptions = selectedGroupIds.map((groupId) => ({
    slug: groupId,
    label: groupLabel(groups, groupId),
  }))
  const selectedCommittee =
    selectedGroupId === null ? null : (committeeOptions.find((option) => option.slug === selectedGroupId) ?? null)

  useEffect(() => {
    const currentRepresentativesByGroupId = form.getValues("representativesByGroupId")
    const nextRepresentativesByGroupId: ApplicationPeriodFormValues["representativesByGroupId"] = {}
    let didRemoveGroup = false

    for (const [groupId, representativeIds] of Object.entries(currentRepresentativesByGroupId)) {
      if (selectedGroupIds.includes(groupId)) {
        nextRepresentativesByGroupId[groupId] = representativeIds
        continue
      }

      didRemoveGroup = true
    }

    if (didRemoveGroup) {
      form.setValue("representativesByGroupId", nextRepresentativesByGroupId, {
        shouldValidate: true,
        shouldDirty: true,
      })
    }

    if (selectedGroupId !== null && !selectedGroupIds.includes(selectedGroupId)) {
      setSelectedGroupId(null)
    }
  }, [form, selectedGroupId, selectedGroupIds])

  useEffect(() => {
    if (errorRevealCount === 0) {
      return
    }

    setIsExpanded(true)
    setShouldScrollIntoView(true)
  }, [errorRevealCount])

  useEffect(() => {
    if (!isExpanded || !shouldScrollIntoView) {
      return
    }

    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
    setShouldScrollIntoView(false)
  }, [isExpanded, shouldScrollIntoView])

  function setRepresentativeIds(groupId: string, nextRepresentativeIds: string[]) {
    form.setValue(
      "representativesByGroupId",
      { ...representativesByGroupId, [groupId]: nextRepresentativeIds },
      { shouldValidate: true, shouldDirty: true }
    )
  }

  if (selectedGroupIds.length === 0) {
    return null
  }

  return (
    <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
      <FieldSet ref={sectionRef} className="gap-3 rounded-xl border border-border bg-muted/20 p-4">
        <CollapsibleTrigger type="button" className="flex w-full items-center justify-between gap-2 text-left">
          <span className="text-base font-medium">
            Ekstra representanter
            {extraRepresentativeCount > 0 ? ` (${extraRepresentativeCount})` : ""}
          </span>
          <IconChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </CollapsibleTrigger>
        <FieldDescription className="-mt-2 mb-0">
          Leder og nestleder har alltid tilgang til intervjutider og rom for sin komité. Legg kun til andre hvis noen
          andre skal gjøre det.
        </FieldDescription>

        <CollapsibleContent>
          {groupsWithExtras.length === 0 ? (
            <Text className="mt-3 text-sm text-muted-foreground">Ingen ekstra representanter.</Text>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {groupsWithExtras.map((groupId) => (
                <li key={groupId} className="flex flex-col gap-3 py-5 first:pt-3">
                  <Text className="text-sm font-medium">{groupLabel(groups, groupId)}</Text>
                  <ul className="flex flex-col gap-3">
                    {(representativesByGroupId[groupId] ?? []).map((userId) => (
                      <li key={userId} className="flex flex-wrap items-center gap-2">
                        <span className="text-sm">{extraUserLabel(extraUsersById.get(userId), userId)}</span>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={disabled}
                          onClick={() => {
                            setRepresentativeIds(
                              groupId,
                              (representativesByGroupId[groupId] ?? []).filter(
                                (representativeId) => representativeId !== userId
                              )
                            )
                          }}
                        >
                          Fjern
                        </Button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-col gap-3">
            <FieldSet>
              <FieldLegend>Legg til representant</FieldLegend>
            </FieldSet>
            <Combobox
              disabled={disabled}
              items={committeeOptions}
              value={selectedCommittee}
              onValueChange={(option: { slug: string; label: string } | null) => {
                setSelectedGroupId(option?.slug ?? null)
              }}
              itemToStringLabel={(option: { slug: string; label: string }) => option.label}
              isItemEqualToValue={(left: { slug: string }, right: { slug: string }) => left.slug === right.slug}
            >
              <ComboboxInput placeholder="Velg komité" className="max-w-md" disabled={disabled} />
              <ComboboxContent>
                <ComboboxEmpty>Ingen komitéer</ComboboxEmpty>
                <ComboboxList>
                  {(option: { slug: string; label: string }) => (
                    <ComboboxItem key={option.slug} value={option}>
                      {option.label}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>

            {selectedGroupId !== null && membersQuery.isPending && (
              <Text className="text-sm text-muted-foreground">Laster medlemmer...</Text>
            )}

            {selectedGroupId !== null && !membersQuery.isPending && (
              <Combobox
                disabled={disabled || availableMembers.length === 0}
                items={availableMembers}
                value={null}
                onValueChange={(member: GroupMember | null) => {
                  if (member === null) {
                    return
                  }

                  if (selectedGroupRepresentativeIds.includes(member.id)) {
                    return
                  }

                  setRepresentativeIds(selectedGroupId, [...selectedGroupRepresentativeIds, member.id])
                }}
                itemToStringLabel={(member: GroupMember) => formatUserLabel(member)}
                isItemEqualToValue={(left: GroupMember, right: GroupMember) => left.id === right.id}
              >
                <ComboboxInput
                  placeholder={`Legg til representant for ${groupLabel(groups, selectedGroupId)}`}
                  className="max-w-md"
                  disabled={disabled || availableMembers.length === 0}
                />
                <ComboboxContent>
                  <ComboboxEmpty>Ingen flere medlemmer</ComboboxEmpty>
                  <ComboboxList>
                    {(member: GroupMember) => (
                      <ComboboxItem key={member.id} value={member}>
                        {formatUserLabel(member)}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            )}
          </div>

          <UnsavedFormChangeNotice
            className="mt-3"
            isVisible={form.formState.dirtyFields.representativesByGroupId !== undefined && !disabled}
          />
        </CollapsibleContent>
      </FieldSet>
    </Collapsible>
  )
}

function groupLabel(groups: Group[], groupId: string) {
  const group = groups.find((candidate) => candidate.slug === groupId)

  if (group === undefined) {
    return groupId
  }

  return getGroupDisplayName(group)
}

function extraUserLabel(user: User | undefined, userId: string) {
  if (user === undefined) {
    return userId
  }

  return formatUserLabel(user)
}
