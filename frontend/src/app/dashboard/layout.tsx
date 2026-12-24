import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Workspace Dashboard",
  description: "Unified WhatsApp Business inbox, automation workflows, campaigns, and analytics.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
