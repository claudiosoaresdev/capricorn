import { afterEach, describe, expect, it, vi } from 'vitest'

import { downloadText } from './download'

describe('downloadText', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('clica num link com o nome do arquivo e só depois solta a URL', () => {
    vi.useFakeTimers()
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('codigos.txt')
        expect(this.href).toBe('blob:x')
      })

    downloadText('codigos.txt', 'a\nb')

    expect(click).toHaveBeenCalled()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
  })
})
