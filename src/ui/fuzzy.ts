export interface FuzzyMatch {
  score: number
  indices: number[]
}

const isBoundary = (text: string, idx: number): boolean => {
  if (idx === 0) return true
  const prev = text[idx - 1]
  if (prev === ' ' || prev === '-' || prev === '_' || prev === '/' || prev === '.' || prev === ':') return true
  // CamelCase boundary.
  const cur = text[idx]
  return prev >= 'a' && prev <= 'z' && cur >= 'A' && cur <= 'Z'
}

/**
 * Scores a single query string against a target string using subsequence matching.
 * Higher is better. Returns null when the query is not a subsequence of the target.
 */
export function fuzzyMatch(query: string, target: string): FuzzyMatch | null {
  const q = query.trim()
  if (!q) return { score: 0, indices: [] }
  if (!target) return null

  const ql = q.toLowerCase()
  const tl = target.toLowerCase()

  // Fast exact / prefix checks.
  if (tl === ql) {
    const indices = Array.from({ length: q.length }, (_, i) => i)
    const caseBonus = target === q ? 10 : 0
    return { score: 1000 + caseBonus, indices }
  }

  const exactPos = tl.indexOf(ql)
  let bestSub: FuzzyMatch | null = null

  // Greedy subsequence from each possible start of the first character, picking best score.
  for (let start = 0; start < tl.length; start++) {
    if (tl[start] !== ql[0]) continue
    let qi = 0
    let score = 0
    let prevIdx = -1
    let consecutive = 0
    const indices: number[] = []

    for (let ti = start; ti < tl.length && qi < ql.length; ti++) {
      if (tl[ti] !== ql[qi]) continue
      indices.push(ti)
      score += 10
      if (target[ti] === q[qi]) score += 1
      if (isBoundary(target, ti)) score += ti === 0 ? 22 : 14
      if (prevIdx !== -1) {
        const gap = ti - prevIdx - 1
        if (gap === 0) {
          consecutive += 1
          score += 12 + Math.min(consecutive, 5) * 2
        } else {
          consecutive = 0
          score -= Math.min(gap * 2, 16)
        }
      }
      prevIdx = ti
      qi += 1
    }

    if (qi !== ql.length) break
    // Slightly prefer shorter targets and earlier starts.
    score -= start * 0.5
    score -= Math.max(0, target.length - q.length) * 0.3
    if (!bestSub || score > bestSub.score) {
      bestSub = { score, indices }
    }
    // Bound work on very long targets.
    if (start > 64) break
  }

  if (exactPos !== -1) {
    const indices = Array.from({ length: q.length }, (_, i) => exactPos + i)
    const boundary = isBoundary(target, exactPos)
    let score = 0
    if (exactPos === 0) score = 500
    else if (boundary) score = 350 - exactPos * 0.5
    else score = 200 - exactPos * 0.5
    score -= Math.max(0, target.length - q.length) * 0.3
    if (target.slice(exactPos, exactPos + q.length) === q) score += 5
    if (!bestSub || score >= bestSub.score) return { score, indices }
  }

  return bestSub
}

export interface RankedItem<T> {
  item: T
  score: number
}

/**
 * Ranks items by fuzzy matching query tokens across one or more fields.
 * Field 0 (primary label) is weighted highest.
 */
export function fuzzySearch<T>(
  items: T[],
  query: string,
  getFields: (item: T) => string | string[],
): RankedItem<T>[] {
  const trimmed = query.trim()
  if (!trimmed) return items.map((item) => ({ item, score: 0 }))

  const tokens = trimmed.split(/\s+/).filter(Boolean)
  const results: RankedItem<T>[] = []

  for (const item of items) {
    const raw = getFields(item)
    const fields = Array.isArray(raw) ? raw : [raw]

    // Try matching the full query against the primary field first for best exact/prefix boost.
    let total = 0
    let matchedAll = true

    for (const token of tokens) {
      let bestTokenScore = -Infinity
      for (let i = 0; i < fields.length; i++) {
        const m = fuzzyMatch(token, fields[i])
        if (!m) continue
        const weight = i === 0 ? 1.0 : i === 1 ? 0.65 : 0.45
        const weighted = m.score * weight
        if (weighted > bestTokenScore) bestTokenScore = weighted
      }
      if (bestTokenScore === -Infinity) {
        matchedAll = false
        break
      }
      total += bestTokenScore
    }

    if (!matchedAll) continue

    // Bonus when the full multi-token query matches the primary field directly.
    if (tokens.length > 1 && fields[0]) {
      const whole = fuzzyMatch(trimmed, fields[0])
      if (whole) total += whole.score * 0.5
    }

    results.push({ item, score: total })
  }

  results.sort((a, b) => b.score - a.score)
  return results
}
