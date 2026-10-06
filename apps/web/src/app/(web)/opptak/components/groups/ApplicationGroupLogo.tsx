import { GroupLogo } from "@/components/atoms/GroupLogo"
import { OnlineIcon } from "@/components/atoms/OnlineIcon"
import { cn } from "@dotkomonline/ui"
import type { ApplicationGroup } from "../../hooks/useApplicationGroups"

interface ApplicationGroupLogoProps {
  group: Pick<ApplicationGroup, "name" | "imageUrl">
  className?: string
}

export const ApplicationGroupLogo = ({ group, className }: ApplicationGroupLogoProps) => {
  const container = cn("flex size-10 shrink-0 items-center justify-center rounded-full p-1", className)

  if (group.imageUrl == null || group.imageUrl === "") {
    return (
      <span className={container} aria-hidden>
        <OnlineIcon size={64} className="size-full" />
      </span>
    )
  }

  return (
    <GroupLogo
      src={group.imageUrl}
      alt={group.name}
      width={80}
      height={80}
      className="size-full"
      containerClassName={container}
    />
  )
}
