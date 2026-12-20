import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "CanvasCraft · Draw together, live",
  description:
    "A real-time collaborative whiteboard with live cursors, chat, video calls and replayable sessions.",
};

export const viewport: Viewport = { themeColor: "#070708" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body className={`${geistSans.variable} ${geistMono.variable} bg-[#070708] font-sans text-zinc-50 antialiased`}>
        {children}
      </body>
    </html>
  );
}
