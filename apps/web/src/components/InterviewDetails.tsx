import { MazemapEmbed } from "@/components/MazemapEmbed"
import type { getMapLocation } from "@/utils/mazemap"
import { cn, Text } from "@dotkomonline/ui"
import { IconCalendarClock, IconMapPin } from "@tabler/icons-react"
import type { ReactNode } from "react"

interface InterviewDetailsProps {
  time: ReactNode
  locationName: string
  room: NonNullable<ReturnType<typeof getMapLocation>>["room"]
  hasBackground?: boolean
}

export const InterviewDetails = ({ time, locationName, room, hasBackground = true }: InterviewDetailsProps) => {
  const location = locationName === "" ? "Møtested kommer" : locationName

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        className={cn(
          "flex flex-wrap gap-x-6 gap-y-2",
          hasBackground ? "rounded-xl bg-gray-100 px-4 py-3 dark:bg-stone-700" : "px-3"
        )}
      >
        <div className="flex items-center gap-2">
          <IconCalendarClock aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <div className="font-medium tabular-nums">{time}</div>
        </div>
        {room === null && (
          <div className="flex min-w-0 items-center gap-2">
            <IconMapPin aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <Text className="wrap-anywhere">{location}</Text>
          </div>
        )}
      </div>
      {room !== null && <MazemapEmbed room={room} roomName={location} />}
    </div>
  )
}
