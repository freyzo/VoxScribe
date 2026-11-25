import type { Metadata, Viewport } from 'next'
import { Source_Serif_4 } from 'next/font/google'
import { TrayInit } from '@/components/tray-init'
import './globals.css'


const serif = Source_Serif_4({ subsets: ['latin'], variable: '--font-serif-face', display: 'swap' })

export const metadata: Metadata = {
  title: 'VoxScribe - Local AI Voice Dictation',
  description: 'Privacy-first AI voice dictation powered by local models. Real-time speech-to-text with intelligent editing.',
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
    <html lang="en" style={{ backgroundColor: "#FAF9F5" }}>
      <body
        className={`${serif.variable} font-sans antialiased`}
        style={{ backgroundColor: "var(--background, #FAF9F5)" }}
      >
        <div
          id="app-loading"
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#FAF9F5",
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
