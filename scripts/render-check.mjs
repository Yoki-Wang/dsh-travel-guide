// Render smoke test: load client.js, run apply() against the real slot API
// shape, then render the page and every child component with a minimal React
// shim. It cannot judge visuals — it catches the class of bug that leaves the
// panel blank (a ReferenceError or a bad prop deep in the tree).
//
//   node scripts/render-check.mjs
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const noop = () => {}
const elementStub = { style: {}, click: noop, remove: noop, setAttribute: noop, appendChild: noop, focus: noop, print: noop }

globalThis.window = {
  localStorage: {
    store: new Map(),
    getItem(key) { return this.store.has(key) ? this.store.get(key) : null },
    setItem(key, value) { this.store.set(key, value) },
    removeItem(key) { this.store.delete(key) },
  },
  confirm: () => true,
  open: () => null,
  print: noop,
  addEventListener: noop,
  removeEventListener: noop,
}
globalThis.document = {
  createElement: () => ({ ...elementStub }),
  createElementNS: () => ({ ...elementStub }),
  body: { appendChild: noop, removeChild: noop },
  head: { appendChild: noop },
  querySelectorAll: () => [],
}

let captured
globalThis.window.__ModuleLoader__ = { load(registration) { captured = registration } }

let hookState = []
let hookIndex = 0

class Component {
  constructor(props) { this.props = props || {}; this.state = {} }
  setState(next) { this.state = { ...this.state, ...(typeof next === 'function' ? next(this.state) : next) } }
}

const useState = (initial) => {
  const index = hookIndex++
  if (!(index in hookState)) hookState[index] = typeof initial === 'function' ? initial() : initial
  return [hookState[index], (next) => { hookState[index] = typeof next === 'function' ? next(hookState[index]) : next }]
}
const useEffect = () => { hookIndex += 1 }
const useRef = (value) => {
  const index = hookIndex++
  if (!(index in hookState)) hookState[index] = { current: value }
  return hookState[index]
}
const useCallback = (fn) => { hookIndex += 1; return fn }
const useMemo = (fn) => { hookIndex += 1; return fn() }

const React = {
  createElement(type, props, ...children) { return { type, props: props || {}, children } },
  Component,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
}

const requireShim = (name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require(${name})`)
}

// eslint-disable-next-line no-new-func
const run = new Function('window', 'document', 'require', source)
run(globalThis.window, globalThis.document, requireShim)

const plugin = captured.factory(requireShim)
const registrations = []
const slots = {
  inject(_name, callback) {
    const off = callback()
    return () => { if (typeof off === 'function') off() }
  },
  register(options, component) {
    registrations.push({ options, component })
    return () => {}
  },
}

plugin.apply({
  get(name) {
    if (name === 'layout') return { selectPanel: noop }
    if (name === 'slots') return slots
    return undefined
  },
  effect(fn) { return fn() },
  inject: noop,
  slots,
})

function walk(element, path, depth) {
  if (element == null || element === false || element === true) return
  if (typeof element === 'string' || typeof element === 'number') return
  if (Array.isArray(element)) {
    element.forEach((child, index) => walk(child, `${path}[${index}]`, depth))
    return
  }
  if (depth > 40) throw new Error(`depth limit at ${path}`)
  const { type, props, children } = element
  if (typeof type === 'function' && type.prototype instanceof Component) {
    const name = type.name || 'class'
    const instance = new type({ ...props, children })
    hookState = []
    hookIndex = 0
    walk(instance.render(), `${path} > ${name}`, depth + 1)
    return
  }
  if (typeof type === 'function') {
    const name = type.name || 'anonymous'
    hookState = []
    hookIndex = 0
    let output
    try {
      output = type({ ...props, children })
    } catch (error) {
      const message = error && error.stack ? error.stack.split('\n').slice(0, 4).join('\n') : String(error)
      throw new Error(`render failed in ${path} > ${name}\n${message}`)
    }
    walk(output, `${path} > ${name}`, depth + 1)
    return
  }
  children.forEach((child, index) => walk(child, `${path}/${String(type)}[${index}]`, depth + 1))
}

let failed = 0
for (const entry of registrations) {
  const name = `${entry.options.name}#${entry.options.key || entry.options.id}`
  try {
    walk(entry.component({}), name, 0)
    console.log(`render OK  ${name}`)
  } catch (error) {
    failed += 1
    console.error(String(error.message || error))
  }
}
if (failed > 0) process.exitCode = 1
else console.log(`all ${registrations.length} registrations render`)
