import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// desmonta o que foi renderizado entre testes (sem globals, o RTL não faz sozinho)
afterEach(() => {
  cleanup()
})
