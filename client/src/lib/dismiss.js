// "Close it on Escape or a tap / click outside": shared by the phone menu and the theme picker.
// Plain DOM code (no React), so it can be tested without a browser.
// box: the element that counts as inside (the menu, the picker). onClose gets the reason.
export function listenForDismiss(doc, box, onClose) {
  const onKey = (e) => {
    if (e.key === 'Escape') onClose('escape')
  }
  // pointerdown: one event for mouse, touch and pen, before the click lands somewhere else
  const onPointer = (e) => {
    if (box && !box.contains(e.target)) onClose('outside')
  }
  doc.addEventListener('keydown', onKey)
  doc.addEventListener('pointerdown', onPointer)
  return () => {
    doc.removeEventListener('keydown', onKey)
    doc.removeEventListener('pointerdown', onPointer)
  }
}
