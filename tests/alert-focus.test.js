import { describe, it, expect } from 'vitest'
import {
  canTakeFocus,
  focusBeforeAlert,
  moveFocusToFirst,
  restoreFocusFromAlert,
} from '../src/components/report/alert-focus.js'

/** Minimal DOM double: a node tree with focus bookkeeping on a fake document. */
function makeDoc() {
  const doc = { activeElement: null, body: null, exportBtn: null }
  const node = ({ parent = null, focusable = true, visible = true, connected = true, attrs = {} } = {}) => {
    const el = {
      ownerDocument: doc,
      parent,
      isConnected: connected,
      disabled: false,
      attrs,
      getClientRects: () => (visible ? [{}] : []),
      contains(other) {
        for (let n = other; n; n = n.parent) if (n === el) return true
        return false
      },
      closest(sel) {
        const keys = sel.match(/inert|hidden|aria-hidden/g) ?? []
        for (let n = el; n; n = n.parent) if (keys.some((k) => k in n.attrs)) return n
        return null
      },
      focus() {
        if (focusable) doc.activeElement = el
      },
    }
    return el
  }
  doc.body = node()
  doc.activeElement = doc.body
  doc.querySelector = () => doc.exportBtn
  return { doc, node }
}

describe('restoreFocusFromAlert — "Kapat" must not drop focus to <body>', () => {
  it('moves focus from inside the alert to the "PDF rapor" trigger', () => {
    const { doc, node } = makeDoc()
    const alert = node({ parent: doc.body })
    const dismiss = node({ parent: alert })
    doc.exportBtn = node({ parent: doc.body })
    dismiss.focus()
    expect(restoreFocusFromAlert(alert, null)).toBe(doc.exportBtn)
    expect(doc.activeElement).toBe(doc.exportBtn)
  })

  it('falls back to the element focused before the alert when the trigger cannot take focus', () => {
    const { doc, node } = makeDoc()
    const alert = node({ parent: doc.body })
    const dismiss = node({ parent: alert })
    const prior = node({ parent: doc.body })
    doc.exportBtn = node({ parent: doc.body, visible: false }) // ör. katlanmış panel
    dismiss.focus()
    expect(restoreFocusFromAlert(alert, prior)).toBe(prior)
    expect(doc.activeElement).toBe(prior)
  })

  it('skips a candidate that ignores .focus() (no tabindex) and one inside an inert subtree', () => {
    const { doc, node } = makeDoc()
    const alert = node({ parent: doc.body })
    const dismiss = node({ parent: alert })
    const inert = node({ parent: doc.body, attrs: { inert: '' } })
    doc.exportBtn = node({ parent: doc.body, focusable: false })
    dismiss.focus()
    expect(restoreFocusFromAlert(alert, node({ parent: inert }))).toBeNull()
  })

  it('does nothing when focus was not inside the alert (focus elsewhere is kept)', () => {
    const { doc, node } = makeDoc()
    const alert = node({ parent: doc.body })
    const elsewhere = node({ parent: doc.body })
    doc.exportBtn = node({ parent: doc.body })
    elsewhere.focus()
    expect(restoreFocusFromAlert(alert, null)).toBeNull()
    expect(doc.activeElement).toBe(elsewhere)
  })

  it('tolerates a missing alert node', () => {
    expect(restoreFocusFromAlert(null, null)).toBeNull()
  })
})

describe('canTakeFocus / focusBeforeAlert / moveFocusToFirst', () => {
  it('rejects body, disconnected, disabled, hidden and in-container elements', () => {
    const { doc, node } = makeDoc()
    const alert = node({ parent: doc.body })
    const disabled = node({ parent: doc.body })
    disabled.disabled = true
    expect(canTakeFocus(doc.body)).toBe(false)
    expect(canTakeFocus(node({ connected: false }))).toBe(false)
    expect(canTakeFocus(disabled)).toBe(false)
    expect(canTakeFocus(node({ parent: doc.body, visible: false }))).toBe(false)
    expect(canTakeFocus(node({ parent: alert }), alert)).toBe(false)
    expect(canTakeFocus(node({ parent: doc.body }), alert)).toBe(true)
  })

  it('remembers the pre-alert focus but never <body> or the alert itself', () => {
    const { doc, node } = makeDoc()
    const alert = node({ parent: doc.body })
    expect(focusBeforeAlert(alert)).toBeNull()
    const btn = node({ parent: doc.body })
    btn.focus()
    expect(focusBeforeAlert(alert)).toBe(btn)
    node({ parent: alert }).focus()
    expect(focusBeforeAlert(alert)).toBeNull()
  })

  it('returns null when no candidate takes focus', () => {
    const { doc, node } = makeDoc()
    const alert = node({ parent: doc.body })
    expect(moveFocusToFirst([null, undefined, node({ parent: doc.body, focusable: false })], alert)).toBeNull()
  })
})
