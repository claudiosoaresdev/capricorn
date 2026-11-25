/** Glifo do Capricorn (Paper): três camadas deslocadas, ciano/ácido/rosa. */
const GLYPH = [
  'M10 30 24 16H96L114 0H124L104 30Z',
  'M0 37H36L30 51H0Z',
  'M0 58H26L20 72H0Z',
  'M0 79H36L30 93H0Z',
  'M10 100H110L104 114H24Z',
]

const LAYERS = [
  { dx: 10, fill: 'var(--color-brand-cyan)' },
  { dx: 5, fill: 'var(--color-brand-acid)' },
  { dx: 0, fill: 'var(--color-brand-pink)' },
]

export function CapricornLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 135 114"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {LAYERS.map(({ dx, fill }) => (
        <g key={dx} transform={`translate(${dx} 0)`}>
          {GLYPH.map((d) => (
            <path key={d} d={d} fill={fill} />
          ))}
        </g>
      ))}
    </svg>
  )
}
