"use client"

import DOMPurify from "isomorphic-dompurify"
import { Text } from "../../atoms/Typography/Text"
import { cn } from "../../utils"
import { ReadMore } from "../ReadMore/ReadMore"
import { richTextClasses } from "./rich-text-classes"

interface RichTextProps {
  content: string
  className?: string
  disableLinks?: boolean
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
  disableLinks = false,
  maxLines,
  readMoreText = "Vis mer",
  readLessText = "Vis mindre",
  hideToggleButton = false,
  stickyToggle,
  toggleButtonClassName,
}: RichTextProps) {
  const sanitizedHTML = prepareRichText(content, { disableLinks })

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

interface PrepareRichTextOptions {
  disableLinks: boolean
}

function prepareRichText(content: string, options: PrepareRichTextOptions) {
  const body = DOMPurify.sanitize(content, { RETURN_DOM: true }) as HTMLBodyElement

  if (options.disableLinks) {
    replaceLinksWithSpans(body)
  }

  addHorizontalScrollingWrapperToElements(body)

  return body.innerHTML
}

// You cannot have anchors within anchors in HTML, so this can be used to allow the rich text to be a part of a link
function replaceLinksWithSpans(body: HTMLBodyElement) {
  const links = body.querySelectorAll("a")

  for (const link of links) {
    const styledText = body.ownerDocument.createElement("span")

    // This copies the attributes so we can apply the same styling as it would have otherwise (both links and mentions).
    for (const { name, value } of link.attributes) {
      if (name === "class" || name === "style" || name.startsWith("data-")) {
        styledText.setAttribute(name, value)
      }
    }

    if (styledText.dataset.type !== "mention") {
      styledText.classList.add("rich-text-link")
    }

    styledText.append(...link.childNodes)
    link.replaceWith(styledText)
  }
}

// This wraps pre (multiline code block) and img in a horizontal scrolling wrapper to prevent them from overflowing the
// container, and allow the user to scroll horizontally to see the entire content on smaller screens/container sizes.
// The classes are defined in rich-text-classes.ts
function addHorizontalScrollingWrapperToElements(body: HTMLBodyElement) {
  const overflowingElements = body.querySelectorAll("pre, img")

  for (const element of overflowingElements) {
    const wrapper = body.ownerDocument.createElement("div")
    wrapper.className = element.localName === "pre" ? "code-wrapper" : "image-wrapper"

    element.replaceWith(wrapper)
    wrapper.append(element)
  }
}
