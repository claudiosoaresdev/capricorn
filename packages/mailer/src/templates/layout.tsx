import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from '@react-email/components'
import type { CSSProperties, ReactNode } from 'react'

// Tokens do design system (Paper › Capricorn · Design system), claros.
const color = {
  ink: '#0D0B14',
  pink: '#FF2E88',
  text: '#16121C',
  muted: '#5F5869',
  surface: '#FFFFFF',
  haze: '#F3F1F6',
  fill: '#F6F4F8',
  border: '#E3DFE8',
  primary: '#D4136F',
  onPrimary: '#FFFFFF',
  onDark: '#FFFFFF',
} as const

// Fontes seguras para e-mail, com a fonte da marca primeiro.
const font = {
  display: "Anybody, 'Arial Black', Arial, Helvetica, sans-serif",
  sans: "Geist, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
  mono: "'JetBrains Mono', Menlo, Consolas, 'Courier New', monospace",
} as const

const styles = {
  body: {
    margin: 0,
    padding: '24px 12px',
    backgroundColor: color.haze,
    fontFamily: font.sans,
  },
  card: {
    maxWidth: '600px',
    margin: '0 auto',
    backgroundColor: color.surface,
    border: `1px solid ${color.border}`,
    borderRadius: '8px',
    overflow: 'hidden',
  },
  brand: { backgroundColor: color.ink, padding: '20px 28px' },
  brandName: {
    margin: 0,
    fontFamily: font.display,
    fontSize: '17px',
    fontWeight: 800,
    letterSpacing: '0.04em',
    lineHeight: '24px',
    color: color.onDark,
  },
  brandBar: { height: '3px', backgroundColor: color.pink, margin: 0 },
  content: { padding: '32px 28px 8px' },
  title: {
    margin: '0 0 16px',
    fontFamily: font.display,
    fontSize: '28px',
    fontWeight: 700,
    letterSpacing: '-0.01em',
    lineHeight: '34px',
    color: color.text,
  },
  paragraph: {
    margin: '0 0 16px',
    fontSize: '15px',
    lineHeight: '22px',
    color: color.text,
  },
  muted: {
    margin: '0 0 16px',
    fontSize: '13px',
    lineHeight: '18px',
    color: color.muted,
  },
  button: {
    display: 'inline-block',
    backgroundColor: color.primary,
    color: color.onPrimary,
    fontFamily: font.sans,
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: '20px',
    padding: '10px 20px',
    borderRadius: '6px',
    textDecoration: 'none',
  },
  link: { color: color.primary, wordBreak: 'break-all' },
  code: {
    margin: '0 0 16px',
    padding: '16px 20px',
    backgroundColor: color.fill,
    border: `1px solid ${color.border}`,
    borderRadius: '6px',
    fontFamily: font.mono,
    fontSize: '32px',
    fontWeight: 700,
    letterSpacing: '0.12em',
    lineHeight: '40px',
    textAlign: 'center',
    color: color.text,
  },
  footer: {
    margin: 0,
    padding: '16px 28px 24px',
    fontFamily: font.mono,
    fontSize: '11px',
    letterSpacing: '0.08em',
    lineHeight: '16px',
    color: color.muted,
  },
} satisfies Record<string, CSSProperties>

export function EmailLayout(props: {
  preview: string
  title: string
  children: ReactNode
}) {
  return (
    <Html lang="pt-BR">
      <Head />
      <Preview>{props.preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.card}>
          <Section style={styles.brand}>
            <Text style={styles.brandName}>CAPRICORN</Text>
          </Section>
          <Section style={styles.brandBar} />
          <Section style={styles.content}>
            <Heading as="h1" style={styles.title}>
              {props.title}
            </Heading>
            {props.children}
          </Section>
          <Text style={styles.footer}>
            CAPRICORN · E-MAIL AUTOMÁTICO, NÃO RESPONDA
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export function Paragraph(props: { children: ReactNode }) {
  return <Text style={styles.paragraph}>{props.children}</Text>
}

export function Muted(props: { children: ReactNode }) {
  return <Text style={styles.muted}>{props.children}</Text>
}

export function ActionButton(props: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: '8px 0 20px' }}>
      <Button href={props.href} style={styles.button}>
        {props.children}
      </Button>
    </Section>
  )
}

/** Mostra o endereço por extenso, para quem não consegue tocar no botão. */
export function VisibleLink(props: { href: string }) {
  return (
    <Text style={styles.muted}>
      <a href={props.href} style={styles.link}>
        {props.href}
      </a>
    </Text>
  )
}

export function CodeBox(props: { children: ReactNode }) {
  return <Text style={styles.code}>{props.children}</Text>
}
