import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Connect WhatsApp Business Account",
  description:
    "Sign in or register to connect your Meta WhatsApp Cloud API phone number or explore Demo Sandbox mode.",
  alternates: {
    canonical: "/connect",
  },
};

export default function ConnectLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
