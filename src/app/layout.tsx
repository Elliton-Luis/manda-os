import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { OSProvider } from "@/context/OSContext";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#eef2f7",
};

export const metadata: Metadata = {
  applicationName: "mandaOS",
  title: {
    default: "mandaOS — Ordens de Serviço Simplificadas",
    template: "%s · mandaOS",
  },
  description:
    "Crie ordens de serviço em segundos e mande o comprovante direto no WhatsApp do seu cliente.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: ["/icon.svg"],
    apple: ["/icon.svg"],
  },
  openGraph: {
    title: "mandaOS — Ordens de Serviço Simplificadas",
    description:
      "Comprovantes de ordem de serviço simples, bonitos e enviados direto no WhatsApp.",
    siteName: "mandaOS",
    locale: "pt_BR",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col text-[#1b191a] selection:bg-[#201d1e] selection:text-[#f4f7fc]">
        <OSProvider>{children}</OSProvider>
      </body>
    </html>
  );
}
