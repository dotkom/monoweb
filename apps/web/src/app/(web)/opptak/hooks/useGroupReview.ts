import { useEffect, useRef, useState } from "react"

export const useGroupReview = (isChoosingGroups: boolean) => {
  const applicationStepContent = useRef<HTMLDivElement>(null)
  const applicationFooter = useRef<HTMLElement>(null)
  const [hasReviewedGroups, setHasReviewedGroups] = useState(false)

  useEffect(() => {
    const content = applicationStepContent.current
    const footer = applicationFooter.current

    if (!isChoosingGroups || hasReviewedGroups || content === null || footer === null) {
      return
    }

    const updateGroupSelectionEnd = () => {
      const hasReachedEnd = content.getBoundingClientRect().bottom <= footer.getBoundingClientRect().top + 1

      if (hasReachedEnd) {
        setHasReviewedGroups(true)
      }
    }

    updateGroupSelectionEnd()

    const resizeObserver = new ResizeObserver(updateGroupSelectionEnd)
    resizeObserver.observe(content)
    resizeObserver.observe(footer)
    window.addEventListener("scroll", updateGroupSelectionEnd, { passive: true, capture: true })
    window.addEventListener("resize", updateGroupSelectionEnd)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("scroll", updateGroupSelectionEnd, true)
      window.removeEventListener("resize", updateGroupSelectionEnd)
    }
  }, [isChoosingGroups, hasReviewedGroups])

  return { applicationStepContent, applicationFooter, hasReviewedGroups }
}
