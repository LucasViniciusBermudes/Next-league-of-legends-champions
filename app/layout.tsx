// ----------------------------------------------------------------
// Layout raiz: envolve toda página do site. Carrega as fontes
// Geist (variáveis CSS, usadas em globals.css), define o <title>
// padrão da aba, e coloca o Header (busca + invocador fixo) fixo
// em toda página, antes do conteúdo de cada rota.
// ----------------------------------------------------------------

import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import Header from './Header'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

// Título/descrição padrão da aba (páginas específicas, como a de
// campeão, sobrescrevem isso via generateMetadata).
export const metadata: Metadata = {
  title: 'LoL Champions',
  description: 'Galeria de campeões de League of Legends',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Header />
        {children}
      </body>
    </html>
  )
}
