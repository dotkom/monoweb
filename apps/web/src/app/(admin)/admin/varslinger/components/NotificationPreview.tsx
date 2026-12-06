"use client"

import { NotificationItem } from "@/components/Navbar/NotificationItem"
import { NotificationPayload } from "@/components/Navbar/NotificationPayload"
import type { NotificationManagement } from "@dotkomonline/rpc/notification"
import { Card, Text } from "@dotkomonline/ui"

export function NotificationPreview({ notification }: { notification: NotificationManagement }) {
  return (
    <Card className="px-4">
      <Text className="text-xs font-medium text-muted-foreground">Forhåndsvisning</Text>
      <div className="max-w-96" inert>
        <NotificationItem notification={notification} readAt={null}>
          <NotificationPayload notification={notification} />
        </NotificationItem>
      </div>
    </Card>
  )
}
