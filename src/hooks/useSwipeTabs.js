import { useRef } from 'react'

// Sideways swipes on the page move to the next or previous part of a section.
// A swipe is ignored when it starts on something that scrolls sideways, on a
// form field, or inside an element marked data-noswipe (like food rows, which
// swipe to delete).
export default function useSwipeTabs(onPrev, onNext) {
  const start = useRef(null)

  function blocked(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.dataset?.noswipe !== undefined) return true
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(n.tagName)) return true
      if (n.scrollWidth > n.clientWidth + 2) {
        const ox = getComputedStyle(n).overflowX
        if (ox === 'auto' || ox === 'scroll') return true
      }
    }
    return false
  }

  return {
    onTouchStart(e) {
      if (e.touches.length !== 1 || blocked(e.target)) { start.current = null; return }
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() }
    },
    onTouchEnd(e) {
      const s = start.current
      start.current = null
      if (!s) return
      const dx = e.changedTouches[0].clientX - s.x
      const dy = e.changedTouches[0].clientY - s.y
      if (Date.now() - s.t > 600) return
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return
      if (dx < 0) onNext()
      else onPrev()
    },
  }
}
