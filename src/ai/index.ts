/**
 * The optional AI chat. Only this file and `AiSlot` are in the main bundle: the panel, the AI SDK, markdown and the
 * recipes load when the panel is first opened.
 */
import { create } from 'zustand'

export { AiSlot } from './AiSlot'

/** Selections attached to the next message, as ids: what they hold is read when it is sent. */
export const useChips = create<{ chips: string[][]; typing: number }>()(() => ({ chips: [], typing: 0 }))

/** The user opened the chat to write something. Not the same as the tab being remembered at start. */
export const askToType = () => useChips.setState((s) => ({ typing: s.typing + 1 }))

export function addToChat(ids: string[]) {
  if (ids.length) useChips.setState((s) => ({ chips: [...s.chips, ids] }))
}
