import type { Metadata, Viewport } from 'next'
import { Source_Serif_4 } from 'next/font/google'
import { TrayInit } from '@/components/tray-init'
import './globals.css'

const serif = Source_Serif_4({ subsets: ['latin'], variable: '--font-serif-face', display: 'swap' })

export const metadata: Metadata = {
  title: 'VoxScribe - Local AI Voice Dictation',
  description: 'Private, on-device English voice dictation for macOS.',
}

export const viewport: Viewport = {
  themeColor: '#FAF9F5',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* In the desktop app, enable the glass styles before first paint. */}
        <script
          dangerouslySetInnerHTML={{
            __html: "if('__TAURI_INTERNALS__' in window)document.documentElement.classList.add('glass')",
          }}
        />
      </head>
      <body className={`${serif.variable} font-sans antialiased`}>
        <div
          id="app-loading"
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--background)",
            color: "#3D3929",
            fontSize: "1rem",
          }}
        >
          Loading VoxScribe…
        </div>
        <div id="app-root"><TrayInit />{children}</div>
      </body>
    </html>
  )
}
