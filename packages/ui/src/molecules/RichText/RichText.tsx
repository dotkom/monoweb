"use client"

import DOMPurify from "isomorphic-dompurify"
import { Text } from "../../atoms/Typography/Text"
import { cn } from "../../utils"
import { ReadMore } from "../ReadMore/ReadMore"
import { richTextClasses } from "./rich-text-classes"

interface RichTextProps {
  content: string
  className?: string
  maxLines?: number
  readMoreText?: string
  readLessText?: string
  hideToggleButton?: boolean
  stickyToggle?: boolean
  toggleButtonClassName?: string
}

export function RichText({
  content,
  className,
  maxLines,
  readMoreText = "Vis mer",
  readLessText = "Vis mindre",
  hideToggleButton = false,
  stickyToggle,
  toggleButtonClassName,
}: RichTextProps) {
  const sanitizedHTML = prepareRichText(content)

  // Prose docs:
  // https://github.com/tailwindlabs/tailwindcss-typography
  const RichTextContent = (
    <Text
      element="div"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized
      dangerouslySetInnerHTML={{ __html: sanitizedHTML }}
      className={cn(richTextClasses, className)}
    />
  )

  if (!maxLines) {
    return RichTextContent
  }

  return (
    <ReadMore
      maxLines={maxLines}
      readMoreText={readMoreText}
      readLessText={readLessText}
      hideToggleButton={hideToggleButton}
      stickyToggle={stickyToggle}
      toggleButtonClassName={toggleButtonClassName}
    >
      {RichTextContent}
    </ReadMore>
  )
}

function prepareRichText(content: string) {
  const body = DOMPurify.sanitize(content, { RETURN_DOM: true }) as HTMLBodyElement

  const overflowingElements = body.querySelectorAll("pre, img")

  for (const element of overflowingElements) {
    const wrapper = body.ownerDocument.createElement("div")
    wrapper.className = element.localName === "pre" ? "code-wrapper" : "image-wrapper"

    element.replaceWith(wrapper)
    wrapper.append(element)
  }

  return body.innerHTML
}
