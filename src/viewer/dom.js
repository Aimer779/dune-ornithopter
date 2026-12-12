export const $ = (sel) => document.querySelector(sel)
export const all = (sel) => document.querySelectorAll(sel)
export function attr(el, key, value) {
  const encoded = String(value)
  if (el.getAttribute(key) !== encoded) el.setAttribute(key, encoded)
}
export const on = (el, value) => attr(el, 'aria-pressed', value)
export function visible(el, value) {
  const hidden = !value
  if (el.hidden !== hidden) el.hidden = hidden
}
export const use = (el, id) => attr(el.querySelector('use'), 'href', '#' + id)
export function text(selector, value) {
  const el = typeof selector === 'string' ? $(selector) : selector
  if (el.textContent !== String(value)) el.textContent = value
}

export function flag(el, name, value) {
  const set = !!value
  if (el.hasAttribute(name) !== set) el.toggleAttribute(name, set)
}
