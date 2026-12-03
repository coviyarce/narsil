// Density: "compact" (the default) or "comfortable", the Covi-pi-1 density tokens. The choice lives on <html> as
// data-density (the tokens switch on it, dialogs included) and in localStorage. app/index.html sets the attribute
// before the first paint with the same key and default, so there is no flash.
export const DENSITY_KEY = 'narsil.density'
export const DENSITIES = ['compact', 'comfortable']
export const DEFAULT_DENSITY = 'compact'

/** The saved density, or the default when nothing valid is saved or storage is unavailable. */
export function readDensity(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(DENSITY_KEY)
    return DENSITIES.includes(v) ? v : DEFAULT_DENSITY
  } catch {
    return DEFAULT_DENSITY
  }
}

/** Put a density on <html> and save it. An unknown value is ignored. Returns the density now in force. */
export function applyDensity(density, root = globalThis.document?.documentElement, storage = globalThis.localStorage) {
  if (!DENSITIES.includes(density)) return readDensity(storage)
  root?.setAttribute('data-density', density)
  try {
    storage?.setItem(DENSITY_KEY, density)
  } catch {
    /* private mode or blocked storage: the choice lasts for this visit */
  }
  return density
}
