import type { Metadata, Viewport } from 'next'
import { Inter, Geist_Mono } from 'next/font/google'
import { TrayInit } from '@/components/tray-init'
import './globals.css'

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: 'VoxScribe - Local AI Voice Dictation',
  description: 'Privacy-first AI voice dictation powered by local models. Real-time speech-to-text with intelligent editing.',
}

export const viewport: Viewport = {
  themeColor: '#FEEBE7',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" style={{ backgroundColor: "#FEEBE7" }}>
      <body
        className={`${inter.variable} ${geistMono.variable} font-sans antialiased`}
        style={{ backgroundColor: "var(--background, #FEEBE7)" }}
      >
        <div
          id="app-loading"
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#FEEBE7",
            color: "#2E1F1B",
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
