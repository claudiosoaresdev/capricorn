import { Anybody, Geist, JetBrains_Mono } from 'next/font/google'

import { cn } from '@/lib/utils'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
})
const anybody = Anybody({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-anybody',
})

/** Classes do <html> que definem --font-geist, --font-jetbrains-mono e --font-anybody. */
export const fontVariables = cn(
  geist.variable,
  jetbrainsMono.variable,
  anybody.variable,
)
