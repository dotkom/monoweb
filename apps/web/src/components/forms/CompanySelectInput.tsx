"use client"

import { useTRPC } from "@/utils/trpc/client"
import type { Company, CompanyId } from "@dotkomonline/rpc/company"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@dotkomonline/ui"
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"

export type CompanySelectOption = {
  label: string
  value: CompanyId
}

type CompanySelectInputBaseProps = {
  id?: string
  placeholder?: string
  disabled?: boolean
  required?: boolean
  invalid?: boolean
  excludeCompanyIds?: CompanyId[]
}

export type CompanySelectInputProps = CompanySelectInputBaseProps &
  (
    | {
        multiple?: false
        value: string
        onChange: (companyId: string) => void
      }
    | {
        multiple: true
        value: string[]
        onChange: (companyIds: string[]) => void
      }
  )

function toOption(company: Company): CompanySelectOption {
  return { label: company.name, value: company.id }
}

export function CompanySelectInput(props: CompanySelectInputProps) {
  const { id, placeholder, disabled, required, invalid, excludeCompanyIds } = props
  const multiple = props.multiple === true
  const selectedIds = multiple ? props.value : props.value.length > 0 ? [props.value] : []
  const trpc = useTRPC()

  const [searchQuery, setSearchQuery] = useState("")
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("")
  const [open, setOpen] = useState(false)
  const anchor = useComboboxAnchor()

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery)
    }, 300)

    return () => {
      clearTimeout(timeout)
    }
  }, [searchQuery])

  const { data: companiesData, isFetching } = useInfiniteQuery({
    ...trpc.company.findMany.infiniteQueryOptions({
      filter: {
        bySearchTerm: debouncedSearchQuery,
      },
    }),
    select: (data) => data.pages.flatMap((page) => page.items),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  })

  const companies = useMemo(() => companiesData ?? [], [companiesData])

  const newFetchIsPending = isFetching || searchQuery !== debouncedSearchQuery

  const { data: selectedCompaniesData, isLoading: isSelectedCompaniesLoading } = useQuery({
    ...trpc.company.findMany.queryOptions({ filter: { byIds: selectedIds }, take: selectedIds.length }),
    select: (data) => data.items,
    placeholderData: keepPreviousData,
    enabled: selectedIds.length > 0,
  })

  const selectedCompanies = useMemo(() => selectedCompaniesData ?? [], [selectedCompaniesData])

  const options = companies.filter((company) => !excludeCompanyIds?.includes(company.id)).map(toOption)

  const selectedById = new Map(selectedCompanies.map((company) => [company.id, company]))
  const selectedOptions = selectedIds.flatMap((id) => {
    const company = selectedById.get(id)
    return company ? [toOption(company)] : []
  })

  return (
    <Combobox
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setSearchQuery("")
        }
      }}
      id={id}
      multiple={multiple}
      disabled={disabled}
      required={required}
      items={options}
      value={multiple ? selectedOptions : (selectedOptions[0] ?? null)}
      onValueChange={(next: CompanySelectOption | CompanySelectOption[] | null) => {
        if (props.multiple) {
          props.onChange(Array.isArray(next) ? next.map((option) => option.value) : [])
          setSearchQuery("")

          return
        }

        const selected = Array.isArray(next) ? next[0] : next
        props.onChange(selected?.value ?? "")
      }}
      inputValue={multiple || open ? searchQuery : (selectedOptions[0]?.label ?? "")}
      onInputValueChange={(next) => {
        if (!multiple && !open) {
          return
        }

        setSearchQuery(next)
      }}
      itemToStringLabel={(item: CompanySelectOption) => item.label}
      isItemEqualToValue={(a: CompanySelectOption, b: CompanySelectOption) => a.value === b.value}
      autoHighlight={multiple}
    >
      {multiple ? (
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(selected: CompanySelectOption[]) => (
              <>
                {selected.map((item) => (
                  <ComboboxChip key={item.value} className="h-6.5">
                    {item.label}
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  id={id}
                  placeholder={selected.length === 0 ? placeholder : undefined}
                  aria-invalid={invalid ? true : undefined}
                />
              </>
            )}
          </ComboboxValue>
        </ComboboxChips>
      ) : (
        <ComboboxInput
          placeholder={isSelectedCompaniesLoading ? "Henter bedrift..." : placeholder}
          showClear={!required}
          aria-invalid={invalid ? true : undefined}
        />
      )}
      <ComboboxContent anchor={multiple ? anchor : undefined}>
        <ComboboxEmpty>{newFetchIsPending ? "Laster bedrifter..." : "Ingen bedrift funnet"}</ComboboxEmpty>
        <ComboboxList>
          {(item: CompanySelectOption) => (
            <ComboboxItem key={item.value} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
