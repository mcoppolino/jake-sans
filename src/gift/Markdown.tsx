import { useMemo } from 'react'
import { renderMarkdown } from './renderMarkdown'

export function Markdown({ source, className = 'prose' }: { source: string; className?: string }) {
  const html = useMemo(() => renderMarkdown(source), [source])
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />
}
