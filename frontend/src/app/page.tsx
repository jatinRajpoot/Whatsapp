import React from "react";
import type { Metadata } from "next";
import { PublicHomepage } from "@/components/PublicHomepage";

export const metadata: Metadata = {
  title: "WhatsApp Business Automation Platform | Official Meta Cloud API Suite",
  description:
    "Unified WhatsApp Web team inbox, visual drag-and-drop workflow automation, approved Meta template campaigns, CRM contacts, and real-time analytics.",
  alternates: {
    canonical: "/",
  },
};

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "WhatsApp Business Automation Platform",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "Enterprise WhatsApp Business messaging, automation workflows, approved template campaigns, and analytics platform powered by the official Meta WhatsApp Cloud API.",
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "USD",
        lowPrice: "49",
        highPrice: "149",
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "How does this platform connect to WhatsApp?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "It integrates exclusively with the official Meta WhatsApp Business Platform (Cloud API) via Phone Number ID, WhatsApp Business Account ID, System User Access Tokens, and verified webhooks.",
          },
        },
        {
          "@type": "Question",
          name: "Are message templates and bulk campaigns compliant with WhatsApp policies?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. The Campaigns module requires approved WhatsApp templates with structured headers, variable placeholders, footers, and opt-out support aligned with Meta Business messaging policies.",
          },
        },
      ],
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
      <PublicHomepage />
    </>
  );
}
