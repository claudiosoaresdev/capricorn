# @capricorn/design-tokens

Tokens do design system Capricorn para Tailwind v4 e os 32 ícones dos agentes.

Fonte da verdade do desenho: Paper → **Capricorn · Design system** (página Design system,
quadros 1 · Fundamentos e 2 · Temas). As regras de uso estão em [`DESIGN.md`](../../DESIGN.md).

## Uso no CSS

```css
@import 'tailwindcss';
@import '@capricorn/design-tokens/theme.css';
```

Gera as classes de cor, letra, raio e largura: `bg-primary`, `text-live-text`, `border-border`,
`rounded-md`, `font-display`, `text-sm`, `max-w-chat`, `bg-rank-elite`…

Tema escuro (Night City): `data-theme="dark"` no `<html>`. Os nomes não mudam, só os valores.
A variante `dark:` também lê esse atributo.

## Uso no TypeScript

```ts
import {
  agentIconFor,
  agentStatuses,
  colorFor,
  rankForScore,
} from '@capricorn/design-tokens'

rankForScore(74) // { rank: Especialista, next: Elite, missing: 11 }
agentStatuses['sua-vez'] // { label: 'Sua vez', dot: 'primary', text: 'primary-text', bg: 'primary-bg' }
agentIconFor('agente-rook').file // 'agente-NN-a.svg'
```

## Status de funcionalidade

Os sete status de 9 · Funcionalidades: `featureStatuses` (palavra, forma do ícone, cores) na ordem de
`featureStatusOrder`. Desatualizada nunca é marcada à mão:

```ts
import { featureStatuses, resolveFeatureStatus } from '@capricorn/design-tokens'

resolveFeatureStatus('no-ar', 3) // 'desatualizada' (3 commits nos arquivos ligados depois da verificação)
resolveFeatureStatus('desatualizada', 0) // 'no-ar' (verificada de novo)
featureStatuses['em-revisao'] // { label: 'Em revisão', shape: 'alert', icon: 'primary-text', ... }
```

## Ícones dos agentes

`@capricorn/design-tokens/agent-icons/agente-NN-a|b.svg`, NN = 01–16.

- Esquema **A**: rosto verde sobre céu vermelho. Esquema **B**: rosto vermelho sobre céu verde.
- O rosto é sorteado na contratação e gravado no agente; nunca muda depois.
- Tamanhos: 96 quadrado raio 16 · 56 e 40 círculo com anel 2px na cor do rank · 18–39 círculo · < 18 monograma.
- O ícone não carrega status. Vermelho do ícone ≠ erro; verde ≠ Trabalhando. Ponto + palavra ficam ao lado.

## Nomes diferentes do Paper

No Paper as cores de marca e dos ícones não têm o prefixo `color-` (`--brand-ink`, `--agent-red`).
No Tailwind todo token de cor precisa dele, então aqui viram `--color-brand-ink` e `--color-agent-red`.
O tema escuro no Paper usa o sufixo `-dark` (`--color-primary-dark`); aqui é o mesmo nome dentro de
`[data-theme='dark']`.

`--color-on-primary` é o texto sobre o botão principal: branco no claro, Preto Net no escuro.

## Regra

Mudou um token no Paper? Mude aqui no mesmo PR. O teste `tokens.spec.ts` confere que `theme.css`
e `tokens.ts` dizem a mesma coisa.
