import DOMPurify from 'dompurify'
import { marked } from 'marked'

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

// Photos come only through the stop carousel (with credits), so rich text carries no media.
const FORBID_TAGS = ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed']
const MEDIA_TAGS = ['img', 'picture', 'source', 'video', 'audio', 'track', 'svg', 'math']

/** Markdown to HTML that is safe to inject: scripts, handlers, styles, forms and media are stripped. */
export function renderMarkdown(source: string): string {
  const html = marked.parse(source, { async: false, gfm: true })
  return DOMPurify.sanitize(html, {
    FORBID_TAGS: [...FORBID_TAGS, ...MEDIA_TAGS],
    FORBID_ATTR: ['style'],
    ALLOW_DATA_ATTR: false,
  })
}
