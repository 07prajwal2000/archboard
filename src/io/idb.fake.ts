/** In-memory stand-in for idb-keyval in tests. A transaction applies all at once, or not at all when `crash` is set. */
// On globalThis: tests reload modules to open a "new tab", and the database has to outlive that.
const state = ((globalThis as { __idb?: { db: Map<string, unknown>; log: string[]; control: { crash: boolean } } }).__idb ??= {
  db: new Map<string, unknown>(),
  log: [],
  control: { crash: false },
})
export const { db, log, control } = state

const write = (key: string, value: unknown) => {
  db.set(key, value)
  log.push(key)
}

type Tx = { ops: (() => void)[]; commit: () => void }

export const createStore = () => async (_mode: string, run: (store: unknown) => unknown) => {
  const transaction: Tx = { ops: [], commit: () => {} }
  return run({ put: (value: unknown, key: string) => transaction.ops.push(() => write(key, value)), transaction })
}
export const promisifyRequest = async (transaction: Tx) => {
  if (control.crash) throw new Error('crash')
  transaction.ops.forEach((op) => op())
}
export const get = async (key: string) => db.get(key)
export const getMany = async (keys: string[]) => keys.map((k) => db.get(k))
export const set = async (key: string, value: unknown) => write(key, value)
export const update = async (key: string, fn: (old: unknown) => unknown) => write(key, fn(db.get(key)))
export const del = async (key: string) => { db.delete(key) }
export const delMany = async (keys: string[]) => { keys.forEach((k) => db.delete(k)) }
export const keys = async () => [...db.keys()]
