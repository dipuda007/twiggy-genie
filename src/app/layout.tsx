import type { Metadata, Viewport } from "next";
import { Anek_Latin, Rozha_One } from "next/font/google";
import "./globals.css";

const anek = Anek_Latin({ subsets: ["latin"], variable: "--font-anek" });
const rozha = Rozha_One({ subsets: ["latin"], weight: "400", variable: "--font-rozha" });

export const metadata: Metadata = {
  title: { default: "Twiggy Genie", template: "%s | Twiggy Genie" },
  description: "Order food by chat. Check the bill, then say yes.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  // On phones the page shrinks when the keyboard opens, so the message box stays in view.
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0c4b3a" },
    { media: "(prefers-color-scheme: dark)", color: "#0a3428" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${anek.variable} ${rozha.variable}`}>
      <body>{children}</body>
    </html>
  );
}
