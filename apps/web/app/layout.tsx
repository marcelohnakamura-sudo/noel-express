import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Noel Express (provisório)",
  description: "Vídeo personalizado do Papai Noel — em construção.",
  robots: { index: false, follow: false }, // nada indexado antes da aprovação do dono
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#c8102e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="bg-noel-creme text-neutral-900 antialiased">{children}</body>
    </html>
  );
}
