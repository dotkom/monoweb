import { cn, Text } from "@dotkomonline/ui"
import { IconAlertCircle } from "@tabler/icons-react"

interface UnsavedFormChangeNoticeProps {
  isVisible: boolean
  className?: string
}

export function UnsavedFormChangeNotice({ isVisible, className }: UnsavedFormChangeNoticeProps) {
  if (!isVisible) {
    return null
  }

  return (
    <div className={cn("flex items-center gap-1.5 text-yellow-700", className)}>
      <IconAlertCircle size={16} />
      <Text className="text-sm">Lagre nederst i skjemaet for at endringen skal tre i kraft.</Text>
    </div>
  )
}
