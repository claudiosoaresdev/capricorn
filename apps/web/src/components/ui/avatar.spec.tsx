import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Avatar, AvatarFallback } from './avatar'

function fallbackOf(variant: 'initials' | 'company' | 'brand') {
  const { container } = render(
    <Avatar variant={variant}>
      <AvatarFallback>AL</AvatarFallback>
    </Avatar>,
  )
  return {
    root: container.querySelector('[data-slot="avatar"]')?.className ?? '',
    fallback:
      container.querySelector('[data-slot="avatar-fallback"]')?.className ?? '',
  }
}

describe('Avatar variants', () => {
  it('initials: fill-2 mono 700, sem contorno', () => {
    const { root, fallback } = fallbackOf('initials')
    expect(root).toContain('after:border-transparent')
    expect(fallback).toContain('bg-fill-2')
    expect(fallback).toContain('font-mono')
    expect(fallback).not.toContain('bg-muted')
  })

  it('company: quadrado primary com a letra display', () => {
    const { root, fallback } = fallbackOf('company')
    expect(root).toContain('rounded-sm')
    expect(root).not.toContain('rounded-full')
    expect(fallback).toContain('bg-primary')
    expect(fallback).toContain('font-display')
    expect(fallback).toContain('rounded-sm')
  })

  it('brand: brand-ink com a letra brand-pink', () => {
    const { fallback } = fallbackOf('brand')
    expect(fallback).toContain('bg-brand-ink')
    expect(fallback).toContain('text-brand-pink')
  })
})
