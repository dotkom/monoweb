import { cn } from "@dotkomonline/ui"
import type { PropsWithChildren } from "react"
import styles from "../ApplicationFlow.module.css"

export const ApplicationBanner = ({ children, className }: PropsWithChildren<{ className?: string }>) => (
  <div className={cn("flex overflow-hidden rounded-2xl bg-blue-50 dark:bg-blue-950/40", className)}>
    {children}
    <div aria-hidden className="relative ml-auto max-w-2/5 flex-1 overflow-hidden">
      <div className={cn(styles.mesh, "bg-blue-500/25 dark:bg-blue-300/15")} />
    </div>
  </div>
)
