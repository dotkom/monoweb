"use client"

import { useFullPathname } from "@/utils/use-full-pathname"
import { INTEREST_GROUP_COMMENT_BODY_MAX_LENGTH } from "@dotkomonline/rpc/group"
import type { User } from "@dotkomonline/rpc/user"
import { Avatar, AvatarFallback, AvatarImage, Button, cn, InputGroupTextarea, Label, Text } from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { IconSend, IconUser, IconUserPlus } from "@tabler/icons-react"
import { useId, useState, type Ref } from "react"

interface InterestGroupCommentInputProps {
  user?: User
  isLoggedIn: boolean
  canComment: boolean
  isCommentAccessPending?: boolean
  placeholder?: string
  className?: string
  onSubmit: (body: string) => Promise<void>
  onJoin?: () => void
  isPending: boolean
  isJoinPending?: boolean
  autoFocus?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

export const InterestGroupCommentInput = ({
  user,
  isLoggedIn,
  canComment,
  isCommentAccessPending = false,
  placeholder,
  className,
  onSubmit,
  onJoin,
  isPending,
  isJoinPending = false,
  autoFocus = false,
  ref,
}: InterestGroupCommentInputProps) => {
  const [body, setBody] = useState("")
  const fullPathname = useFullPathname()
  const authorizeUrl = createAuthorizeUrl({ returnTo: fullPathname })
  const inputId = useId()

  const trimmedBody = body.trim()
  const remainingCharacters = INTEREST_GROUP_COMMENT_BODY_MAX_LENGTH - body.length
  const shouldShowCharacterCount = remainingCharacters <= 200

  const handleSubmit = async () => {
    if (trimmedBody === "" || trimmedBody.length > INTEREST_GROUP_COMMENT_BODY_MAX_LENGTH) {
      return
    }

    try {
      await onSubmit(trimmedBody)
      setBody("")
    } catch {
      // The mutation handler already shows an error toast and keeps the draft.
    }
  }

  if (!isLoggedIn) {
    return (
      <a
        href={authorizeUrl}
        className={cn(
          "flex w-full flex-row items-center gap-2.5 rounded-lg px-4 py-3 transition-colors",
          "border border-gray-200 bg-gray-50 hover:bg-gray-100 dark:border-stone-700 dark:bg-stone-800 dark:hover:bg-stone-700",
          "focus-within:border-primary/40 focus-within:bg-gray-50 focus-within:ring-2 focus-within:ring-primary/10",
          "dark:focus-within:border-stone-600 dark:focus-within:bg-stone-800",
          className
        )}
      >
        <Avatar className="size-8 shrink-0 self-start">
          <AvatarFallback className="bg-gray-200 dark:bg-stone-600">
            <IconUser className="size-4" />
          </AvatarFallback>
        </Avatar>
        <Text className="text-sm">Logg inn for å starte en samtale</Text>
      </a>
    )
  }

  if (isCommentAccessPending) {
    return (
      <div
        className={cn(
          "flex w-full items-center rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 dark:border-stone-700 dark:bg-stone-800",
          className
        )}
      >
        <Text className="flex min-h-8 items-center text-sm font-medium text-muted-foreground">Laster…</Text>
      </div>
    )
  }

  if (!canComment) {
    return (
      <div
        className={cn(
          "flex w-full flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-stone-700 dark:bg-stone-800",
          className
        )}
      >
        <Text className="flex min-h-8 items-center text-sm font-medium text-muted-foreground">
          Bli medlem for å delta i samtaler
        </Text>
        {onJoin !== undefined && (
          <Button
            variant="default"
            size="sm"
            className="w-fit"
            icon={<IconUserPlus className="size-4" />}
            disabled={isJoinPending}
            onClick={onJoin}
          >
            Bli medlem
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-1">
      <Label
        htmlFor={inputId}
        className={cn(
          "flex w-full cursor-text flex-row items-end gap-2.5 rounded-lg px-4 py-3 transition-colors",
          "border border-gray-200 bg-gray-50 hover:bg-gray-100 dark:border-stone-700 dark:bg-stone-800 dark:hover:bg-stone-700",
          "focus-within:border-primary/40 focus-within:bg-gray-50 focus-within:ring-2 focus-within:ring-primary/10",
          "dark:focus-within:border-stone-600 dark:focus-within:bg-stone-800",
          className
        )}
      >
        <Avatar className="size-8 shrink-0 self-start">
          <AvatarImage src={user?.imageUrl ?? undefined} />
          <AvatarFallback className="bg-gray-200 dark:bg-stone-600">
            <IconUser className="size-4" />
          </AvatarFallback>
        </Avatar>

        <InputGroupTextarea
          id={inputId}
          ref={ref}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={placeholder ?? "Start en samtale…"}
          aria-label={placeholder ?? "Start en samtale…"}
          rows={1}
          autoFocus={autoFocus}
          disabled={isPending}
          maxLength={INTEREST_GROUP_COMMENT_BODY_MAX_LENGTH}
          className={cn(
            "min-h-8 max-h-44 min-w-0 flex-1 resize-none bg-transparent px-0 py-1.5",
            "border-0 text-sm leading-5 font-normal shadow-none focus-visible:ring-0"
          )}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey) {
              return
            }

            event.preventDefault()
            void handleSubmit()
          }}
        />

        <Button
          type="button"
          size="sm"
          variant="default"
          icon={<IconSend className="size-3.5" />}
          className={cn("h-8 shrink-0 self-end", trimmedBody === "" && "hidden")}
          disabled={isPending}
          onClick={(event) => {
            event.stopPropagation()
            void handleSubmit()
          }}
        >
          Send
        </Button>
      </Label>

      {shouldShowCharacterCount && (
        <Text className="px-1 text-xs text-muted-foreground">{Math.max(remainingCharacters, 0)} tegn igjen</Text>
      )}
    </div>
  )
}
