// The public landing page (/) leads to the integrated app and its Forge log says where the project stands.
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

describe('landing page', () => {
  it('has a prominent Open Narsil button to /app/ near the top, and the Forge log reads Playable and Try it', async () => {
    const { default: App } = await import('../../src/App.vue')
    const w = mount(App, { attachTo: document.body })
    const open = w.find('main .intro a')
    expect(open.exists()).toBe(true)
    expect(open.text()).toContain('Open Narsil')
    expect(open.attributes('href')).toBe('/app/')
    expect(open.classes().join(' ')).toMatch(/primary/)
    const log = w.find('#road').element.parentElement.textContent
    expect(log).toContain('Phase 0')
    expect(log).toContain('Playable')
    expect(log).not.toContain('Builder')
    expect(log).toContain('Try it: /app/')
    expect(w.find('.forge__try a').attributes('href')).toBe('/app/')
    w.unmount()
  })
})
