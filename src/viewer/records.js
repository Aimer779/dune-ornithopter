const bestKey = 'atreides:passage-north:01'

// Storage is optional in a local file or private browser context.
export function loadBest() {
  try {
    return Number(localStorage.getItem(bestKey))
  } catch {
    return 0
  }
}
export function saveBest(seconds) {
  try {
    localStorage.setItem(bestKey, String(seconds))
  } catch {
    // The active session still owns the record.
  }
}
