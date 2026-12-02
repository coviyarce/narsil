// One knob drag is one undo step: beginDrag on press, endDrag on release (also when the release lands outside the
// knob). Same rule as NsPropNumber. Call inside setup().
import { onBeforeUnmount } from 'vue'

export function useKnobDrag(/** @type {{ beginDrag: () => void, endDrag: () => void }} */ store) {
  let dragging = false
  function end() {
    if (!dragging) return
    dragging = false
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
    store.endDrag()
  }
  function begin(/** @type {PointerEvent} */ event) {
    if (dragging || (event.button ?? 0) > 0) return
    dragging = true
    store.beginDrag()
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  onBeforeUnmount(end)
  return { begin, end, active: () => dragging }
}
