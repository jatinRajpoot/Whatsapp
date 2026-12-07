import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Globe,
  Lock,
  Megaphone,
  MessageSquare,
  ShieldCheck,
  Users,
  Workflow,
} from "lucide-react";
import {
  HomeContactForm,
  HomeFaqList,
  HomeHeaderAuth,
  HomeMobileMenu,
} from "./HomeInteractive";
import { MessageStatusTick, WhatsAppBrandLogo } from "./WhatsAppIcons";

const FAQS = [
  {
    q: "How does this platform connect to WhatsApp?",
    a: "It integrates exclusively with the official Meta WhatsApp Business Platform (Cloud API) via Phone Number ID, WhatsApp Business Account ID, System User Access Tokens, and verified webhooks. No unofficial browser scraping is used.",
  },
  {
    q: "Can I test the full WhatsApp Web interface before connecting a live Meta Business number?",
    a: "Yes. After signing in on the connection page, you can enter Demo Sandbox mode to explore live multi-column chats, drag-and-drop workflow automation, template previews, campaigns, and analytics. Demo data is always clearly labeled separately from live Meta Cloud API traffic.",
  },
  {
    q: "Does Meta Cloud API support WhatsApp Web Linked Devices QR-code login?",
    a: "No. Official Meta WhatsApp Cloud API authenticates through Meta Business onboarding, Phone Number IDs, and OAuth/System User tokens. Linked Devices QR scanning applies only to personal WhatsApp Web sessions or unofficial scraping tools.",
  },
  {
    q: "Are message templates and bulk campaigns compliant with WhatsApp policies?",
    a: "Yes. The Campaigns module requires approved WhatsApp templates with structured headers, variable placeholders ({{1}}, {{2}}), footers, and opt-out support aligned with Meta Business messaging policies.",
  },
];

export function PublicHomepage() {
  return (
    <div
      className="min-h-screen bg-[#F8F4EC] text-[#111B21] flex flex-col overflow-x-hidden"
      style={{
        backgroundImage: "url('/wa-home-bg.svg')",
        backgroundRepeat: "no-repeat",
        backgroundSize: "cover",
        backgroundPosition: "center top",
      }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#075E54] focus:text-white focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-[#FCF5EB]/95 backdrop-blur border-b border-[#E6DFD3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between relative">
          <a href="#home" className="flex items-center gap-2.5">
            <WhatsAppBrandLogo size={32} />
            <div>
              <span className="text-base font-semibold tracking-tight text-[#111B21]">
                WhatsApp Business
              </span>
              <span className="hidden sm:inline-block ml-1.5 text-xs font-medium text-[#075E54] bg-[#E7FCE3] px-2 py-0.5 rounded-full">
                Automation
              </span>
            </div>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#111B21]">
            <a href="#home" className="hover:text-[#075E54] transition-colors">
              Home
            </a>
            <a href="#features" className="hover:text-[#075E54] transition-colors">
              Features
            </a>
            <a href="#business" className="hover:text-[#075E54] transition-colors">
              Business
            </a>
            <a href="#about" className="hover:text-[#075E54] transition-colors">
              About Us
            </a>
            <a href="#contact" className="hover:text-[#075E54] transition-colors">
              Contact
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <HomeHeaderAuth />
          </div>

          <HomeMobileMenu />
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* HERO SECTION */}
        <section
          id="home"
          className="relative overflow-hidden pt-10 pb-14 sm:pt-14 sm:pb-16 lg:min-h-[680px] px-4 sm:px-6 lg:px-8 flex items-center"
        >
          {/* Background image: modern woman using social media */}
          <picture aria-hidden="true" className="absolute inset-0 pointer-events-none select-none">
            <source media="(max-width: 768px)" srcSet="/hero-social-bg-mobile.webp" type="image/webp" />
            <img
              src="/hero-social-bg.webp"
              alt=""
              width={1600}
              height={900}
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover object-[center_18%]"
            />
          </picture>
          {/* Warm readability gradient overlay */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#F8F4EC]/95 via-[#F8F4EC]/85 lg:via-[#F8F4EC]/55 to-[#F8F4EC]/35 lg:to-[#F8F4EC]/15"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#F8F4EC]/75 to-transparent"
          />

          <div className="relative z-10 max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-start">
            <div className="lg:col-span-5 space-y-6 lg:pt-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/95 backdrop-blur-sm border border-[#E6DFD3] text-xs font-semibold text-[#075E54] shadow-sm">
                <ShieldCheck className="w-4 h-4 text-[#075E54]" />
                <span>Official Meta WhatsApp Cloud API Ready</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[50px] font-semibold tracking-tight text-[#111B21] leading-[1.08]">
                Your Conversations. Your Business. One Platform.
              </h1>

              <p className="text-base sm:text-lg text-[#3B4A54] leading-relaxed max-w-xl font-medium">
                Manage every customer chat in a familiar WhatsApp Web workspace while automating keyword replies, interactive flows, approved template campaigns, and real-time analytics.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  href="/connect?mode=register"
                  className="px-6 py-3.5 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-[#111B21] text-sm font-semibold inline-flex items-center gap-2 transition-colors shadow-sm"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/connect"
                  className="px-6 py-3.5 rounded-full bg-white/95 hover:bg-[#F0F2F5] border border-[#D1D7DB] text-[#111B21] text-sm font-semibold inline-flex items-center gap-2 transition-colors shadow-sm"
                >
                  <span>Login</span>
                </Link>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-5 text-xs font-medium text-[#3B4A54]">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#075E54]" />
                  Real-time Socket.IO inbox
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#075E54]" />
                  Visual drag-and-drop workflows
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#075E54]" />
                  Meta-compliant templates
                </span>
              </div>
            </div>

            <div className="hidden lg:block lg:col-span-2" aria-hidden="true" />

            {/* Realistic WhatsApp Web Interface Preview */}
            <div className="lg:col-span-5 lg:mt-52">
              <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-[#E2DDD5] overflow-hidden">
                <div className="h-10 px-4 bg-[#075E54] text-white flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-semibold">
                    <WhatsAppBrandLogo size={20} />
                    <span>WhatsApp Business Web Workspace</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white/15 text-[11px]">
                    Preview
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 min-h-[330px]">
                  <div className="hidden sm:flex sm:col-span-5 flex-col border-r border-[#E9EDEF] bg-white">
                    <div className="p-2.5 border-b border-[#E9EDEF] bg-[#F0F2F5] text-xs font-semibold text-[#111B21]">
                      Active Conversations
                    </div>
                    {[
                      { name: "Sophia Chen", preview: "Can we activate Q4 renewal flow?", time: "13:02", unread: 2, active: true },
                      { name: "Liam O'Connor", preview: "Webhook signature verified.", time: "12:48", unread: 0, active: false },
                      { name: "Nadia Al-Mansoor", preview: "Updated MENA quota received.", time: "12:15", unread: 1, active: false },
                      { name: "Ethan Brooks", preview: "1,420 alerts delivered (99.4%).", time: "11:40", unread: 0, active: false },
                    ].map((item) => (
                      <div
                        key={item.name}
                        className={`px-3 py-2.5 border-b border-[#F0F2F5] flex items-center justify-between gap-2 ${
                          item.active ? "bg-[#F0F2F5]" : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#111B21] truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-[#4A5861] truncate">
                            {item.preview}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] text-[#4A5861]">{item.time}</div>
                          {item.unread > 0 && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded-full bg-[#075E54] text-white text-[10px] font-semibold">
                              {item.unread}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="col-span-12 sm:col-span-7 flex flex-col wa-chat-wallpaper">
                    <div className="px-3.5 py-2.5 bg-[#F0F2F5] border-b border-[#E9EDEF] flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[#111B21]">Sophia Chen</div>
                        <div className="text-[10px] text-[#075E54] font-medium">online</div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#E7FCE3] text-[#075E54] text-[10px] font-semibold">
                        VIP
                      </span>
                    </div>

                    <div className="flex-1 p-2.5 space-y-2 text-[11px] leading-snug">
                      <div className="flex justify-start">
                        <div className="bg-[#F0F2F5] border border-[#E2E6EA] rounded-lg rounded-tl-none px-2.5 py-1.5 max-w-[88%] shadow-sm">
                          <div>Hi team, can we activate the Q4 automated renewal flow?</div>
                          <div className="text-[10px] text-[#4A5861] text-right mt-0.5">13:01</div>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <div className="bg-[#DCF8C6] rounded-lg rounded-tr-none px-2.5 py-1.5 max-w-[88%] shadow-sm">
                          <div className="text-[10px] font-semibold text-[#075E54] mb-0.5">
                            Automated Workflow
                          </div>
                          <div>
                            Hello Sophia, your VIP Renewal Sequence is verified and ready. Select an action below:
                          </div>
                          <div className="mt-1.5 pt-1 border-t border-black/10 text-center text-[#005A87] font-semibold">
                            Activate Q4 Workflow
                          </div>
                          <div className="flex items-center justify-end gap-1 text-[10px] text-[#4A5861] mt-0.5">
                            <span>13:02</span>
                            <MessageStatusTick status="read" />
                          </div>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <div className="bg-[#DCF8C6] rounded-lg rounded-tr-none px-3 py-2 max-w-[85%] shadow-sm">
                          <div>Template batch scheduled for 420 enterprise recipients.</div>
                          <div className="flex items-center justify-end gap-1 text-[10px] text-[#4A5861] mt-1">
                            <span>13:03</span>
                            <MessageStatusTick status="read" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FEATURES & BENEFITS */}
        <section id="features" className="py-16 sm:py-20 bg-white border-y border-[#E9EDEF] px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="max-w-2xl mb-12">
              <h2 className="text-3xl font-semibold text-[#111B21]">
                Built for Teams Who Live Inside WhatsApp
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#54656F]">
                Every module is designed around WhatsApp Web usability—combining instant messaging speed with enterprise automation, CRM segmentation, and verified Meta delivery.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                {
                  icon: MessageSquare,
                  title: "Customer Communication Inbox",
                  desc: "Three-column WhatsApp Web workspace with pinned chats, unread counters, reply quotes, forwarding, media attachments, and voice notes.",
                },
                {
                  icon: Workflow,
                  title: "Visual Messaging Automation",
                  desc: "Drag-and-drop workflow builder for welcome messages, keyword auto-replies, away hours, conditional routing, interactive buttons, and list menus.",
                },
                {
                  icon: Megaphone,
                  title: "Campaign Management",
                  desc: "Send or schedule bulk template broadcasts to CRM segments, groups, or uploaded CSV and Excel lists with delivery and failure logs.",
                },
                {
                  icon: Users,
                  title: "CRM Contact Management",
                  desc: "Organize contacts with custom fields, customer tags, segments, CSV/Excel import-export, and full per-contact conversation history.",
                },
                {
                  icon: BarChart3,
                  title: "Analytics & Reporting",
                  desc: "Track messages sent, delivery rate, blue-tick read rate, reply engagement, campaign ROI, and automation execution benchmarks.",
                },
                {
                  icon: Lock,
                  title: "Secure Meta Cloud Integration",
                  desc: "Connect official Phone Number IDs, WABA IDs, and encrypted server-side tokens with role-based access control and webhook verification.",
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="p-6 rounded-2xl border border-[#E9EDEF] bg-[#F8F9FA] hover:bg-white hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#075E54] text-white flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-semibold text-[#111B21]">{feat.title}</h3>
                    <p className="mt-2 text-sm text-[#54656F] leading-relaxed">{feat.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="business" className="py-16 sm:py-20 bg-[#111B21] text-white px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="max-w-2xl mb-12">
              <div className="text-xs font-semibold uppercase tracking-widest text-[#25D366] mb-2">
                How It Works
              </div>
              <h2 className="text-3xl font-semibold">
                Go from Sign-In to Automated Messaging in Three Steps
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: "01",
                  title: "Authenticate Your Workspace",
                  desc: "Sign in or register your business workspace account with role-based permissions and secure session protection.",
                },
                {
                  step: "02",
                  title: "Connect Official Meta Cloud API",
                  desc: "Verify your business phone number via Meta Phone Number ID, WABA ID, and permanent token—or launch Demo Sandbox mode first.",
                },
                {
                  step: "03",
                  title: "Automate & Scale Conversations",
                  desc: "Activate keyword workflows, dispatch approved WhatsApp template campaigns, and monitor delivery metrics in real time.",
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-6 rounded-2xl bg-[#202C33] border border-white/10 space-y-3"
                >
                  <div className="text-2xl font-bold text-[#25D366]">{item.step}</div>
                  <h3 className="text-lg font-semibold">{item.title}</h3>
                  <p className="text-sm text-[#AEBAC1] leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* PRICING PLANS */}
        <section className="py-16 sm:py-20 bg-transparent px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className="text-3xl font-semibold text-[#111B21]">Transparent Pricing Plans</h2>
              <p className="mt-2 text-sm text-[#54656F]">
                Scale your WhatsApp Business operations from small support teams to high-throughput enterprise messaging.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  tier: "Starter",
                  price: "$49",
                  period: "/month",
                  desc: "For growing teams starting with shared inbox and basic auto-replies.",
                  features: ["1 WhatsApp Business Number", "3 Team Agents", "5 Active Automation Flows", "CSV Contact Import & Export"],
                  featured: false,
                },
                {
                  tier: "Growth",
                  price: "$149",
                  period: "/month",
                  desc: "For scaling commerce and SaaS teams running campaigns and workflows.",
                  features: ["3 WhatsApp Business Numbers", "15 Team Agents with RBAC", "Unlimited Visual Workflows", "Bulk Campaigns & Analytics"],
                  featured: true,
                },
                {
                  tier: "Enterprise",
                  price: "Custom",
                  period: "",
                  desc: "For high-volume organizations requiring dedicated Meta throughput and SLAs.",
                  features: ["Unlimited WABA Numbers", "Custom Webhook & CRM Sync", "Dedicated Solutions Engineer", "99.95% Uptime SLA"],
                  featured: false,
                },
              ].map((plan) => (
                <div
                  key={plan.tier}
                  className={`p-6 rounded-2xl bg-white border flex flex-col justify-between transition-shadow hover:shadow-md ${
                    plan.featured ? "border-[#25D366] ring-2 ring-[#25D366]/20 shadow-lg" : "border-[#E6DFD3]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold text-[#111B21]">{plan.tier}</h3>
                      {plan.featured && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#E7FCE3] text-[#075E54] text-xs font-semibold">
                          Most Popular
                        </span>
                      )}
                    </div>
                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-[#111B21]">{plan.price}</span>
                      <span className="text-xs text-[#54656F]">{plan.period}</span>
                    </div>
                    <p className="mt-2 text-xs text-[#54656F]">{plan.desc}</p>
                    <ul className="mt-5 space-y-2.5 text-sm text-[#111B21]">
                      {plan.features.map((f) => (
                        <li key={f} className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-[#075E54] shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    href="/connect?mode=register"
                    className={`mt-6 py-2.5 rounded-full text-center text-sm font-semibold transition-colors ${
                      plan.featured
                        ? "bg-[#25D366] hover:bg-[#1ebe5d] text-[#111B21]"
                        : "bg-[#F0F2F5] hover:bg-[#E9EDEF] text-[#111B21]"
                    }`}
                  >
                    Choose {plan.tier}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ABOUT US & FAQ */}
        <section id="about" className="py-16 sm:py-20 bg-white border-t border-[#E9EDEF] px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#075E54]">
                <Globe className="w-4 h-4" />
                <span>About Us</span>
              </div>
              <h2 className="text-3xl font-semibold text-[#111B21]">
                Enterprise Messaging Built on Official Standards
              </h2>
              <p className="text-sm text-[#54656F] leading-relaxed">
                We build reliable customer communication software exclusively atop the official Meta WhatsApp Business Platform. Our mission is to give support, sales, and operations teams the speed and familiarity of WhatsApp Web backed by enterprise-grade workflows, security, and analytics.
              </p>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <h3 className="text-lg font-semibold text-[#111B21] mb-3">
                Frequently Asked Questions
              </h3>
              <HomeFaqList faqs={FAQS} />
            </div>
          </div>
        </section>

        {/* CONTACT SECTION */}
        <section id="contact" className="py-16 bg-[#F0F2F5] border-t border-[#E9EDEF] px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-[#E9EDEF] shadow-sm p-6 sm:p-8">
            <h2 className="text-2xl font-semibold text-[#111B21]">Contact Our Team</h2>
            <p className="mt-1 text-sm text-[#54656F]">
              Have questions about Meta Business verification, throughput limits, or custom integrations?
            </p>
            <HomeContactForm />
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="bg-[#111B21] text-[#AEBAC1] py-10 px-4 sm:px-6 lg:px-8 border-t border-white/10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5 text-white font-semibold">
            <WhatsAppBrandLogo size={24} />
            <span>WhatsApp Business Automation Platform</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#business" className="hover:text-white">How It Works</a>
            <a href="#about" className="hover:text-white">FAQ</a>
            <Link href="/connect" className="hover:text-white">Connect WhatsApp</Link>
          </div>
          <div>Official Meta Cloud API Architecture</div>
        </div>
      </footer>
    </div>
  );
}
