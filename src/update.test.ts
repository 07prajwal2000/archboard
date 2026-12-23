import { beforeEach, expect, test, vi } from 'vitest'

let change: () => void
let active: boolean
const reload = vi.fn()
const show = vi.fn()
const stored = new Map<string, string>()

const editor = (unsaved: boolean, failure: string | null = null) => () =>
  Promise.resolve({ save: async () => {}, hasUnsavedWork: () => unsaved, saveFailure: () => failure })

async function start(controller: object | null, loaded: Parameters<typeof import('./update').watchUpdates>[0]) {
  vi.resetModules()
  const sw = { controller, addEventListener: (_: string, f: () => void) => (change = f) }
  vi.stubGlobal('navigator', { serviceWorker: sw, userActivation: { get hasBeenActive() { return active } } })
  ;(await import('./update')).watchUpdates(loaded, show)
}
const takeOver = async () => {
  change()
  await new Promise((r) => setTimeout(r))
}

beforeEach(() => {
  active = false
  reload.mockClear()
  show.mockClear()
  stored.clear()
  vi.stubGlobal('document', { addEventListener: () => {} })
  vi.stubGlobal('location', { reload })
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) })
})

test('a first visit does nothing', async () => {
  await start(null, () => null)
  await takeOver()
  expect(reload).not.toHaveBeenCalled()
  expect(show).not.toHaveBeenCalled()
})

test('an untouched page reloads by itself, but not twice in a row', async () => {
  await start({}, () => null)
  await takeOver()
  expect(reload).toHaveBeenCalledTimes(1)
  await start({}, () => null)
  await takeOver()
  expect(reload).toHaveBeenCalledTimes(1)
  expect(show).toHaveBeenCalledTimes(1)
})

test('a used or unsaved page only shows the notice', async () => {
  active = true
  await start({}, () => null)
  await takeOver()
  active = false
  await start({}, editor(true))
  await takeOver()
  expect(reload).not.toHaveBeenCalled()
  expect(show).toHaveBeenCalledTimes(2)
})

test('Reload stays when saving fails', async () => {
  active = true
  await start({}, editor(true, 'Storage is full.'))
  await takeOver()
  expect(await show.mock.calls[0][0]()).toBe('Storage is full.')
  expect(reload).not.toHaveBeenCalled()
})
