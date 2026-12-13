import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "HITL Studio — Human-in-the-loop drafting",
  description:
    "Draft with DeepSeek, review every word, and approve before anything ships. A human-in-the-loop workspace powered by LangGraph and Redis.",
};

export const viewport: Viewport = {
  themeColor: "#0b0a07",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#0b0a07] font-sans text-zinc-100">
        {children}
      </body>
    </html>
  );
}
