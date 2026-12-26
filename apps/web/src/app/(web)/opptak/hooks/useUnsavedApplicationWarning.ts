import { useEffect, useRef } from "react"

function getInAppLeaveAnchor(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return null
  }

  const target = event.target

  if (!(target instanceof Element)) {
    return null
  }

  const anchor = target.closest("a")

  if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) {
    return null
  }

  const destination = new URL(anchor.href, window.location.href)
  const isSameOrigin = destination.origin === window.location.origin
  const hasPathChanged = destination.pathname !== window.location.pathname
  const hasSearchChanged = destination.search !== window.location.search
  const isLeavingPage = isSameOrigin && (hasPathChanged || hasSearchChanged)

  if (!isLeavingPage) {
    return null
  }

  return anchor
}

/**
 * Shows the browser's built-in leave warning while `shouldWarn` is true.
 *
 * Refresh, tab close, and other full page unloads use `beforeunload`.
 * In-app links are turned into full navigations so the same dialog can appear.
 * The dialog is available only when the document is about to unload.
 */
export function useUnsavedApplicationWarning(shouldWarn: boolean) {
  const shouldWarnRef = useRef(shouldWarn)
  shouldWarnRef.current = shouldWarn

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (shouldWarnRef.current) {
        event.preventDefault()
      }
    }

    const handleClick = (event: MouseEvent) => {
      if (!shouldWarnRef.current) {
        return
      }

      const anchor = getInAppLeaveAnchor(event)

      if (anchor === null) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      window.location.assign(anchor.href)
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    document.addEventListener("click", handleClick, true)

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload)
      document.removeEventListener("click", handleClick, true)
    }
  }, [])
}
