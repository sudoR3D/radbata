import type { Metadata } from "next";
import "./styles/tokens.css";
import "./styles/shop.css";
import "./styles/console.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "RADBata — One Order, No Matter What",
  description:
    "A tiny order system where an order is created exactly once, no matter how fast you click.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
