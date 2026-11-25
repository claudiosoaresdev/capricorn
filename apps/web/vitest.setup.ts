import { configure } from '@testing-library/react'

// findBy*/waitFor esperam até 3 s (o padrão é 1 s): consultas por papel no
// jsdom são lentas e, com a máquina ocupada (turbo rodando lint, tipos e
// build junto), o primeiro render passava de 1 s e o teste falhava à toa
configure({ asyncUtilTimeout: 3000 })

// o RadioGroup do Radix mede os itens com ResizeObserver, que o jsdom não tem
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
