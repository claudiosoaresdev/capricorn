import { notFound } from 'next/navigation'

// caminhos desconhecidos dentro de um locale caem no [locale]/not-found.tsx
export default function CatchAllPage() {
  notFound()
}
