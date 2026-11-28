import { describe, it, expect } from 'vitest'
import { listenForDismiss } from './dismiss.js'

// A fake document (Node's EventTarget) and a box that contains one known element.
function setup() {
  const doc = new EventTarget()
  const inside = { name: 'a link in the menu' }
  const box = { contains: (el) => el === inside }
  const reasons = []
  const stop = listenForDismiss(doc, box, (r) => reasons.push(r))
  const key = (k) => doc.dispatchEvent(Object.assign(new Event('keydown'), { key: k }))
  const tap = (target) => {
    const e = new Event('pointerdown')
    Object.defineProperty(e, 'target', { value: target })
    doc.dispatchEvent(e)
  }
  return { inside, reasons, stop, key, tap }
}

describe('listenForDismiss (phone menu, theme picker)', () => {
  it('closes on Escape, not on other keys', () => {
    const { reasons, key } = setup()
    key('Enter')
    key('Tab')
    expect(reasons).toEqual([])
    key('Escape')
    expect(reasons).toEqual(['escape'])
  })

  it('closes on a tap outside the box, not inside it', () => {
    const { reasons, tap, inside } = setup()
    tap(inside)
    expect(reasons).toEqual([])
    tap({ name: 'the page behind' })
    expect(reasons).toEqual(['outside'])
  })

  it('stops listening once cleaned up (the menu closed)', () => {
    const { reasons, stop, key, tap } = setup()
    stop()
    key('Escape')
    tap({ name: 'the page behind' })
    expect(reasons).toEqual([])
  })
})
