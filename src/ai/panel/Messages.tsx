import { getToolName, isToolUIPart } from 'ai'
import { Trash2 } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { setHighlight } from '../../canvas'
import { describeChanges, toolLine, type Call, type Change } from '../describe'
import type { ChatMessage } from '../history'
import { Markdown } from './Markdown'
import { button, primary } from './ui'

const json = (value: unknown) => {
  const text = JSON.stringify(value, null, 1) ?? ''
  return text.length > 4000 ? `${text.slice(0, 4000)}…` : text
}
const summary = 'cursor-pointer select-none rounded text-[11px] text-muted hover:text-ink'
const raw = 'mt-1 max-h-48 overflow-auto rounded border border-line bg-raised p-2 font-mono text-[10px] whitespace-pre-wrap break-words'

export const Message = memo(function Message({ message }: { message: ChatMessage }) {
  if (message.role === 'user') {
    const { text, attached, recipe } = message.metadata ?? {}
    return (
      <div className="ml-6 rounded-md border border-line bg-raised px-2.5 py-1.5 whitespace-pre-wrap break-words">
        <span className="sr-only">You: </span>
        {recipe && <span className="mr-1.5 font-mono text-[11px] text-accent">/{recipe}</span>}
        {text}
        {!!attached && <div className="text-[11px] text-muted">{attached === 1 ? '1 object' : `${attached} objects`} attached</div>}
      </div>
    )
  }
  return (
    <div className="space-y-2 break-words">
      <span className="sr-only">Assistant: </span>
      {message.parts.map((part, i) => {
        if (part.type === 'text') return part.text ? <Markdown key={i} text={part.text} /> : null
        if (part.type === 'reasoning') {
          return part.text ? (
            <details key={i}>
              <summary className={summary}>Reasoning</summary>
              <div className="mt-1 border-l-2 border-line pl-2 text-[11px] text-muted whitespace-pre-wrap">{part.text}</div>
            </details>
          ) : null
        }
        if (!isToolUIPart(part)) return null
        const output = part.state === 'output-available' ? part.output : undefined
        const failed = part.state === 'output-error' ? part.errorText : undefined
        return (
          <details key={part.toolCallId}>
            <summary className={summary}>{toolLine(getToolName(part), part.state, part.input, output)}</summary>
            <pre className={raw}>{json(part.input)}{failed ? `\n\n${failed}` : output !== undefined ? `\n\n${json(output)}` : ''}</pre>
          </details>
        )
      })}
    </div>
  )
})

export interface Pending extends Call { approvalId: string }
export function pendingIn(message: ChatMessage | undefined): Pending[] {
  if (message?.role !== 'assistant') return []
  return message.parts.flatMap((part) =>
    isToolUIPart(part) && part.state === 'approval-requested' && !part.approval.isAutomatic
      ? [{ approvalId: part.approval.id, name: getToolName(part), input: part.input }]
      : [])
}

/** One card for everything the model wants to change at once. */
export function ApprovalCard({ calls, onAnswer }: { calls: Pending[]; onAnswer: (approved: boolean, reason?: string, auto?: boolean) => void }) {
  const [reason, setReason] = useState('')
  const [changes] = useState<Change[]>(() => describeChanges(calls))
  const all = changes.flatMap((c) => c.ids)
  const clear = () => setHighlight([])
  useEffect(() => clear, [])

  return (
    <section
      aria-label="Proposed changes"
      className="rounded-md border border-accent/60 bg-panel"
      onPointerEnter={() => setHighlight(all)}
      onPointerLeave={clear}
    >
      <h3 className="px-2.5 py-1.5 border-b border-line text-[11px] font-semibold uppercase tracking-wide">
        {changes.length === 1 ? 'Proposed change' : `${changes.length} proposed changes`}
      </h3>
      <ul className="max-h-56 overflow-y-auto py-1">
        {changes.map((change, i) => (
          <li
            key={i}
            tabIndex={change.ids.length ? 0 : undefined}
            className={`flex items-start gap-1.5 px-2.5 py-0.5 text-[12px] hover:bg-raised ${change.danger ? 'text-danger font-medium' : ''}`}
            onPointerEnter={() => setHighlight(change.ids)}
            onPointerLeave={() => setHighlight(all)}
            onFocus={() => setHighlight(change.ids)}
            onBlur={clear}
          >
            {change.danger && <Trash2 aria-hidden="true" className="w-3 h-3 mt-0.5 shrink-0" />}
            <span className="min-w-0 break-words">{change.text}</span>
          </li>
        ))}
      </ul>
      <div className="p-2 border-t border-line space-y-2">
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          // Otherwise the same Enter lands in the message box, which takes the focus.
          onKeyDown={(e) => { if (e.key === 'Enter' && reason.trim()) { e.preventDefault(); onAnswer(false, reason.trim()) } }}
          aria-label="Reason for rejecting (optional)"
          placeholder="Reason for rejecting (optional)"
          className="w-full h-6 px-2 rounded border border-line bg-raised text-[11px] outline-none focus:border-accent"
        />
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={primary} onClick={() => onAnswer(true)}>Apply</button>
          <button type="button" className={button} onClick={() => onAnswer(false, reason.trim() || undefined)}>Reject</button>
          <button type="button" className={button} onClick={() => onAnswer(true, undefined, true)}>Apply and switch to Auto</button>
        </div>
      </div>
    </section>
  )
}
