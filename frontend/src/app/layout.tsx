import type { Metadata, Viewport } from "next";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "WhatsApp Business Automation Platform",
    template: "%s | WhatsApp Business Automation",
  },
  description:
    "Enterprise WhatsApp Business messaging, automation workflows, approved template campaigns, and analytics platform powered by the official Meta WhatsApp Cloud API.",
  keywords: [
    "WhatsApp Business API",
    "Meta Cloud API",
    "WhatsApp Automation",
    "WhatsApp CRM",
    "WhatsApp Broadcast Campaigns",
    "WhatsApp Templates",
  ],
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "/",
    siteName: "WhatsApp Business Automation Platform",
    title: "WhatsApp Business Automation Platform",
    description:
      "Manage every customer chat in a familiar WhatsApp Web workspace while automating keyword replies, interactive flows, and approved template campaigns.",
    images: [
      {
        url: "/hero-social-bg.webp",
        width: 1600,
        height: 900,
        alt: "WhatsApp Business Automation Platform Workspace",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "WhatsApp Business Automation Platform",
    description:
      "Enterprise WhatsApp Business messaging, visual automation workflows, and real-time analytics.",
    images: ["/hero-social-bg.webp"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#075E54",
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
