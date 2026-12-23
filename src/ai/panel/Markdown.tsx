import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const plugins = [remarkGfm]
const webOnly = (url: string) => (/^https?:\/\//i.test(url) ? url : '')

/** A model's text can quote a stranger's canvas: no HTML, nothing loaded from elsewhere, web links only. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="ai-md">
      <ReactMarkdown
        remarkPlugins={plugins}
        skipHtml
        urlTransform={webOnly}
        components={{
          a: ({ href, children }) => (href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children}</span>),
          img: ({ alt }) => <span>{alt}</span>,
          table: ({ children }) => <div className="ai-md-table"><table>{children}</table></div>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
})
