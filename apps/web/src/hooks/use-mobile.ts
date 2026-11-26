import * as React from 'react'

// igual ao `md` dos tokens (--breakpoint-md: 1024px), que o Sidebar usa para mostrar a barra fixa
const MOBILE_BREAKPOINT = 1024
const query = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(query)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

const getSnapshot = () => window.matchMedia(query).matches
// no servidor não há viewport: assume desktop, como o original
const getServerSnapshot = () => false

export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
