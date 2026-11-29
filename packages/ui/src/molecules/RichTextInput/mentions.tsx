import Mention from "@tiptap/extension-mention"
import { Placeholder } from "@tiptap/extensions"
import { ReactRenderer } from "@tiptap/react"
import type { SuggestionProps } from "@tiptap/suggestion"
import { IconCalendarEvent, IconUser, IconUsers } from "@tabler/icons-react"
import { Text } from "../../atoms/Typography/Text"
import { Button } from "../../atoms/Button/Button"
import { cn } from "../../utils"

export interface MentionItem {
  kind: "user" | "group" | "event"
  id: string
  label: string
  href: string
  detail?: string
}

const mentionGroups = {
  user: { label: "Personer", icon: IconUser },
  group: { label: "Grupper", icon: IconUsers },
  event: { label: "Arrangementer", icon: IconCalendarEvent },
}

type MentionListProps = SuggestionProps<MentionItem, MentionItem> & {
  listId: string
  selectedIndex: number
}

function MentionList({ items, command, loading: isLoading, query, listId, selectedIndex }: MentionListProps) {
  const sections = Map.groupBy(items.entries(), ([, item]) => item.kind)

  let message = "Ingen treff"

  if (query.length === 0) {
    message = "Søk etter personer, grupper eller arrangementer"
  } else if (isLoading) {
    message = "Søker..."
  }

  const sectionElements = Array.from(sections, ([kind, entries], sectionIndex) => {
    const { label, icon: MentionIcon } = mentionGroups[kind]
    const hasDetails = entries.some(([, item]) => item.detail !== undefined)
    const isFirstSection = sectionIndex === 0

    return (
      <div
        key={kind}
        className={cn(
          "grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5",
          hasDetails && "grid-cols-[auto_minmax(0,1fr)_fit-content(35%)]"
        )}
      >
        <Text
          element="div"
          className={cn(
            "col-span-full px-1.5 pt-2.5 pb-1 text-sm font-medium text-muted-foreground",
            isFirstSection && "pt-1.5"
          )}
        >
          {label}
        </Text>

        {entries.map(([index, item]) => (
          <Button
            key={item.id}
            variant="unstyled"
            id={`${listId}-${index}`}
            aria-selected={selectedIndex === index}
            tabIndex={-1}
            className="duration-0 col-span-full grid grid-cols-subgrid items-center gap-x-2 rounded-md px-2.5 text-base py-1.5 text-left hover:bg-muted aria-selected:bg-muted"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command(item)}
          >
            <MentionIcon aria-hidden="true" className="size-4.5 shrink-0" />

            <span className="min-w-0 max-w-75 truncate">{item.label}</span>

            {item.detail !== undefined && (
              <span className="min-w-0 max-w-30 truncate ps-1 text-sm font-normal text-muted-foreground">
                {item.detail}
              </span>
            )}
          </Button>
        ))}
      </div>
    )
  })

  return (
    <div className="max-h-64 max-w-[90vw] min-w-56 overflow-y-auto scroll-py-1.5 [scrollbar-width:thin] rounded-xl border border-field-border bg-popover p-1.5 text-sm text-popover-foreground shadow-popover">
      {items.length === 0 && (
        <Text role="status" className="px-2 py-1 text-base">
          {message}
        </Text>
      )}

      <div id={listId} className="flex flex-col gap-0.5">
        {sectionElements}
      </div>
    </div>
  )
}

/**
 * Tiptap manages the popup position and lifecycle through the Suggestion renderer.
 * @see https://tiptap.dev/docs/editor/api/utilities/suggestion
 */
function renderMentionList() {
  const listId = `mentions-${crypto.randomUUID()}`
  let renderer: ReactRenderer<unknown, MentionListProps> | undefined
  let unmount: (() => void) | undefined

  function select(props: MentionListProps) {
    renderer?.updateProps(props)
    const editorElement = props.editor.view.dom

    if (props.items.length === 0) {
      editorElement.removeAttribute("aria-activedescendant")

      return
    }

    const optionId = `${listId}-${props.selectedIndex}`
    const selectedOption = document.getElementById(optionId)

    editorElement.setAttribute("aria-activedescendant", optionId)
    selectedOption?.scrollIntoView({ block: "nearest" })
  }

  return {
    onStart(props: SuggestionProps<MentionItem, MentionItem>) {
      renderer = new ReactRenderer(MentionList, {
        editor: props.editor,
        props: {
          ...props,
          listId,
          selectedIndex: 0,
        },
      })

      renderer.element.classList.add("z-50")

      unmount = props.mount(renderer.element)

      props.editor.view.dom.setAttribute("aria-controls", listId)
    },

    onUpdate(props: SuggestionProps<MentionItem, MentionItem>) {
      select({ ...props, listId, selectedIndex: 0 })
    },

    onKeyDown({ event }: { event: KeyboardEvent }) {
      const props = renderer?.props

      if (props === undefined || props.items.length === 0 || event.isComposing) {
        return false
      }

      if (event.key === "Enter") {
        const selectedItem = props.items[props.selectedIndex]
        props.command(selectedItem)

        return true
      }

      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
        return false
      }

      const direction = event.key === "ArrowDown" ? 1 : -1
      const selectedIndex = (props.selectedIndex + direction + props.items.length) % props.items.length

      select({ ...props, selectedIndex })

      return true
    },

    onExit({ editor }: SuggestionProps<MentionItem, MentionItem>) {
      editor.view.dom.removeAttribute("aria-controls")
      editor.view.dom.removeAttribute("aria-activedescendant")
      unmount?.()
      renderer?.destroy()
      renderer = undefined
    },
  }
}

/**
 * Store mentions as links so published content can render them without an editor.
 * @see https://tiptap.dev/docs/editor/extensions/nodes/mention#renderhtml
 */
const LinkedMention = Mention.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      kind: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-kind"),
        renderHTML: (attributes) => ({ "data-kind": attributes.kind }),
      },
      href: { default: null },
    }
  },

  parseHTML() {
    // Match mention anchors before the ordinary link mark.
    return [
      {
        tag: 'a[data-type="mention"][data-id][data-label][data-kind][href]',
        priority: 100,
        getAttrs: (element) => {
          const href = element.getAttribute("href") ?? ""
          const isMentionLink = /^\/(profil|grupper|interessegrupper|arrangementer)\//.test(href)

          if (!isMentionLink) {
            return false
          }

          return {}
        },
      },
    ]
  },
})

export function createMentionExtensions(searchMentions: (query: string) => Promise<MentionItem[]>) {
  const mention = LinkedMention.configure({
    renderHTML: ({ options, node }) => ["a", options.HTMLAttributes, node.attrs.label],
    suggestion: {
      allowSpaces: true,
      minQueryLength: 1,
      debounce: 180,
      items: ({ query }) => searchMentions(query.trim()),
      render: renderMentionList,
    },
  })

  const placeholder = Placeholder.configure({
    placeholder: "Skriv @ for å nevne en person, gruppe eller et arrangement",
    emptyNodeClass: "mention-placeholder",
    includeChildren: true,
  })

  return [mention, placeholder]
}
