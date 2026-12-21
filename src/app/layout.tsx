import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dellivery NDR Rescue — AI Ops Console",
  description:
    "Multilingual WhatsApp NDR rescue agent & live Ops Console for Dellivery",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
