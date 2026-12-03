import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WhatsApp Business Automation Platform",
  description: "Enterprise WhatsApp Business messaging, automation workflows, campaigns, and analytics platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased bg-[#F0F2F5] text-[#111B21]">
        {children}
      </body>
    </html>
  );
}
