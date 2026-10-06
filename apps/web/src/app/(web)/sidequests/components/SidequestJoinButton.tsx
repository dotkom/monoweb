"use client"

import { useFullPathname } from "@/utils/use-full-pathname"
import type { SidequestRegistrationState } from "@dotkomonline/rpc/sidequest"
import { Button, cn, Text, Tooltip, TooltipContent, TooltipTrigger, type ButtonVariant } from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { IconBan, IconCheck, IconCircleDashedCheck, IconLockFilled, IconX } from "@tabler/icons-react"
import { useEffect, useState, type ReactNode } from "react"
import { SidequestDeadlineLock } from "./SidequestDeadlineLock"

interface Props {
  isLoggedIn: boolean
  registrationState: SidequestRegistrationState
  hasSidequestEnded: boolean
  onRegistrationClick: () => void
  isPending?: boolean
  size?: "sm"
  variant?: ButtonVariant
  className?: string
}

export const SidequestJoinButton = ({
  isLoggedIn,
  registrationState,
  hasSidequestEnded,
  onRegistrationClick,
  isPending = false,
  size,
  variant,
  className,
}: Props) => {
  const fullPathname = useFullPathname()
  const [isConfirmingDeregister, setIsConfirmingDeregister] = useState(false)

  useEffect(() => {
    if (!registrationState.isUserRegistered) {
      setIsConfirmingDeregister(false)
    }
  }, [registrationState.isUserRegistered])

  if (hasSidequestEnded) {
    return null
  }

  const canRegister = registrationState.isRegistrationOpen
  const canDeregister = registrationState.isDeregistrationOpen
  const joinWithoutDeregisterLock = !canDeregister ? (
    <ButtonDeadlineLock reason={getJoinWithoutDeregistrationReason()} />
  ) : undefined
  const queueJoinLabel = registrationState.isAtCapacity ? "Bli med i køen" : "Bli med"
  const queueRegisteredLabel =
    registrationState.queuePosition !== null ? `${registrationState.queuePosition}. i køen` : "Du er i kø"

  if (!isLoggedIn) {
    if (!canRegister) {
      return (
        <DisabledJoinButton
          size={size}
          className={className}
          reason={getRegistrationClosedReason()}
          lockIcon={<IconBan className="size-3.5" />}
        >
          {queueJoinLabel}
        </DisabledJoinButton>
      )
    }

    return (
      <Button
        element="a"
        href={createAuthorizeUrl({ returnTo: fullPathname })}
        size={size}
        variant={variant}
        className={cn(registrationState.isAtCapacity && queueButtonClassName, className)}
        iconRight={joinWithoutDeregisterLock}
      >
        Logg inn for å bli med
      </Button>
    )
  }

  if (registrationState.isUserRegistered) {
    const registeredClassName = registrationState.isUserInQueue ? queueButtonClassName : registeredButtonClassName
    const registeredLabel = registrationState.isUserInQueue ? queueRegisteredLabel : "Du blir med"
    const registeredIcon = registrationState.isUserInQueue ? (
      <IconCircleDashedCheck className="size-3.5" />
    ) : (
      <IconCheck className="size-3.5" />
    )

    if (!canDeregister) {
      return (
        <DisabledJoinButton
          size={size}
          className={className}
          buttonClassName={registeredClassName}
          reason={getDeregistrationClosedReason()}
          icon={registeredIcon}
          lockIcon={<IconLockFilled className="size-3.5" />}
        >
          {registeredLabel}
        </DisabledJoinButton>
      )
    }

    const handleRegisteredClick = () => {
      if (isPending) {
        return
      }

      if (!isConfirmingDeregister) {
        setIsConfirmingDeregister(true)
        return
      }

      onRegistrationClick()
    }

    return (
      <div className={cn("flex items-stretch gap-1", className)}>
        <Button
          size={size}
          className={cn(
            isConfirmingDeregister ? confirmDeregisterButtonClassName : registeredClassName,
            "min-w-0 flex-1"
          )}
          icon={isConfirmingDeregister ? undefined : registeredIcon}
          disabled={isPending}
          onClick={handleRegisteredClick}
        >
          {isConfirmingDeregister ? "Er du sikker?" : registeredLabel}
        </Button>
        {isConfirmingDeregister && (
          <Button
            type="button"
            size={size === "sm" ? "icon-sm" : "icon"}
            variant="outline"
            aria-label="Avbryt avmelding"
            disabled={isPending}
            className="shrink-0"
            onClick={() => {
              setIsConfirmingDeregister(false)
            }}
          >
            <IconX className="size-3.5" />
          </Button>
        )}
      </div>
    )
  }

  if (!canRegister) {
    return (
      <DisabledJoinButton
        size={size}
        className={className}
        reason={getRegistrationClosedReason()}
        lockIcon={<IconBan className="size-3.5" />}
      >
        {queueJoinLabel}
      </DisabledJoinButton>
    )
  }

  return (
    <Button
      size={size}
      variant={registrationState.isAtCapacity ? undefined : variant}
      className={cn(registrationState.isAtCapacity && queueButtonClassName, className)}
      iconRight={joinWithoutDeregisterLock}
      disabled={isPending}
      onClick={onRegistrationClick}
    >
      {queueJoinLabel}
    </Button>
  )
}

const registeredButtonClassName =
  "border-green-200 bg-green-100 text-green-800 hover:border-green-200 hover:bg-green-200 hover:text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-100 dark:hover:border-green-900 dark:hover:bg-green-900 dark:hover:text-green-100"

const queueButtonClassName =
  "border-indigo-200 bg-indigo-100 text-indigo-800 hover:border-indigo-200 hover:bg-indigo-200 hover:text-indigo-800 dark:border-indigo-800 dark:bg-indigo-600/25 dark:text-indigo-100 dark:hover:border-indigo-800 dark:hover:bg-indigo-600/40 dark:hover:text-indigo-100"

const confirmDeregisterButtonClassName =
  "border-red-300 bg-red-300 text-red-950 hover:border-red-200 hover:bg-red-200 hover:text-red-950 dark:border-red-900 dark:bg-red-900 dark:text-red-50 dark:hover:border-red-800 dark:hover:bg-red-800 dark:hover:text-red-50"

function DisabledJoinButton({
  children,
  reason,
  size,
  className,
  buttonClassName,
  icon,
  lockIcon,
}: {
  children: ReactNode
  reason: string
  size?: "sm"
  className?: string
  buttonClassName?: string
  icon?: ReactNode
  lockIcon: ReactNode
}) {
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex cursor-default", className)}>
          <Button
            size={size}
            className={cn("w-full cursor-default disabled:opacity-80 dark:disabled:opacity-50", buttonClassName)}
            disabled
            icon={icon}
            iconRight={lockIcon}
          >
            {children}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="w-fit max-w-64 p-2">
        <Text size="sm">{reason}</Text>
      </TooltipContent>
    </Tooltip>
  )
}

function ButtonDeadlineLock({ reason }: { reason: string }) {
  return (
    <SidequestDeadlineLock reason={reason} className="bg-transparent p-0 text-current" iconClassName="text-current" />
  )
}

export function getRegistrationClosedReason() {
  return "Påmeldingsfristen har utløpt."
}

export function getDeregistrationClosedReason() {
  return "Avmeldingsfristen har utløpt."
}

export function getJoinWithoutDeregistrationReason() {
  return "Du kan fortsatt bli med, men ikke melde deg av. Avmeldingsfristen har utløpt."
}
