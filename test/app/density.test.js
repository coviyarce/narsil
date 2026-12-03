import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import ShellView from '../../src/views/ShellView.vue'
import { composeApp } from '../../src/app/compose.js'
import { createMockEngine } from '../../src/engine/mock.js'
import { DENSITY_KEY, applyDensity, readDensity } from '../../src/app/density.js'

const memory = () => {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, String(v)) }
}

describe('density storage', () => {
  it('defaults to compact and ignores a value it does not know', () => {
    expect(readDensity(memory())).toBe('compact')
    const s = memory()
    s.setItem(DENSITY_KEY, 'huge')
    expect(readDensity(s)).toBe('compact')
  })
  it('applies to the root element and saves', () => {
    const s = memory()
    const root = document.createElement('html')
    expect(applyDensity('comfortable', root, s)).toBe('comfortable')
    expect(root.getAttribute('data-density')).toBe('comfortable')
    expect(readDensity(s)).toBe('comfortable')
    expect(applyDensity('nope', root, s)).toBe('comfortable')
    expect(root.getAttribute('data-density')).toBe('comfortable')
  })
  it('survives storage that throws', () => {
    const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
    const root = document.createElement('html')
    expect(readDensity(broken)).toBe('compact')
    expect(applyDensity('compact', root, broken)).toBe('compact')
    expect(root.getAttribute('data-density')).toBe('compact')
  })
})

describe('density toggle in the top bar', () => {
  let wrapper
  let app
  afterEach(() => {
    wrapper?.unmount()
    app?.dispose()
    localStorage.removeItem(DENSITY_KEY)
    document.documentElement.removeAttribute('data-density')
  })
  it('starts on Compact and switches the page and the saved choice', async () => {
    app = composeApp({ engine: createMockEngine(), storage: null })
    wrapper = mount(ShellView, { props: { app }, attachTo: document.body })
    const radios = wrapper.findAll('input[name="ns-density"]')
    expect(radios.map((r) => r.element.value)).toEqual(['comfortable', 'compact'])
    expect(radios.find((r) => r.element.value === 'compact').element.checked).toBe(true)
    await radios.find((r) => r.element.value === 'comfortable').setValue(true)
    expect(document.documentElement.getAttribute('data-density')).toBe('comfortable')
    expect(localStorage.getItem(DENSITY_KEY)).toBe('comfortable')
  })
})

describe('issue 44: the number field keeps its figures', () => {
  it('the stylesheet gives the Inspector number input a minimum width and lets the row wrap', () => {
    const css = readFileSync('src/app/density.css', 'utf8')
    expect(css).toMatch(/\.ns-prop-number \.cp-number-field__row \{[^}]*flex-wrap: wrap/)
    expect(css).toMatch(/\.cp-input \{[^}]*min-width: 8ch/)
  })
})
