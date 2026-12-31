import { Text, cn } from "@dotkomonline/ui"

type HamburgerProps = {
  open: boolean
  className?: string
}

export function Hamburger({ open, className = "" }: HamburgerProps) {
  return (
    <Text
      element="span"
      aria-hidden
      className={cn("w-10 h-10 relative inline-flex items-center justify-center rounded-full", className)}
    >
      <Text
        element="span"
        className={cn(
          "absolute left-1/2 -translate-x-1/2 block h-[0.15rem] w-5 bg-black dark:bg-white rounded-full transition-transform duration-(--menu-duration) ease-out motion-reduce:transition-none",
          open ? "translate-y-0 rotate-45" : "translate-y-[5px] rotate-0"
        )}
      />
      <Text
        element="span"
        className={cn(
          "absolute left-1/2 -translate-x-1/2 block h-[0.15rem] w-5 bg-black dark:bg-white rounded-full transition-transform duration-(--menu-duration) ease-out motion-reduce:transition-none",
          open ? "translate-y-0 -rotate-45" : "-translate-y-[5px] rotate-0"
        )}
      />
    </Text>
  )
}
