import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kart — Online Shopping India (Flipkart Architecture Clone)",
  description: "Production-grade Flipkart clone built with 100% free open-source tools",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
