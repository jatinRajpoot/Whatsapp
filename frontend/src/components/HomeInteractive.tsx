"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Menu, Send, X } from "lucide-react";
import { apiRequest, clearAuthToken, getAuthToken } from "@/lib/api";

export function HomeHeaderAuth() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    apiRequest<{ authenticated: boolean }>("/api/auth/me")
      .then((res) => {
        if (res.authenticated) setIsAuthenticated(true);
      })
      .catch(() => {
        clearAuthToken();
      });
  }, []);

  if (isAuthenticated) {
    return (
      <Link
        href="/dashboard"
        className="px-5 py-2.5 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-[#111B21] text-sm font-semibold flex items-center gap-2 transition-colors"
      >
        <span>Open Dashboard</span>
        <ArrowRight className="w-4 h-4" />
      </Link>
    );
  }

  return (
    <>
      <Link
        href="/connect"
        className="px-4 py-2 rounded-full border border-[#111B21]/20 hover:border-[#111B21] text-sm font-medium text-[#111B21] transition-colors"
      >
        Login
      </Link>
      <Link
        href="/connect?mode=register"
        className="px-5 py-2.5 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-[#111B21] text-sm font-semibold flex items-center gap-1.5 transition-colors"
      >
        <span>Get Started</span>
        <ArrowRight className="w-4 h-4" />
      </Link>
    </>
  );
}

export function HomeMobileMenu() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setMobileMenuOpen((p) => !p)}
        className="md:hidden p-2 rounded-lg text-[#111B21] hover:bg-black/5"
        aria-label="Toggle navigation menu"
        aria-expanded={mobileMenuOpen}
        aria-controls="mobile-nav"
      >
        {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
      </button>

      {mobileMenuOpen && (
        <div
          id="mobile-nav"
          className="md:hidden absolute left-0 right-0 top-[72px] bg-white border-t border-[#E9EDEF] px-4 py-4 space-y-3 text-sm font-medium shadow-md"
        >
          <a href="#home" onClick={() => setMobileMenuOpen(false)} className="block py-1">
            Home
          </a>
          <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block py-1">
            Features
          </a>
          <a href="#business" onClick={() => setMobileMenuOpen(false)} className="block py-1">
            Business
          </a>
          <a href="#about" onClick={() => setMobileMenuOpen(false)} className="block py-1">
            About Us
          </a>
          <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="block py-1">
            Contact
          </a>
          <div className="pt-2 flex gap-2">
            <Link
              href="/connect"
              className="flex-1 py-2.5 text-center rounded-full border border-[#111B21]/25"
            >
              Login
            </Link>
            <Link
              href="/connect?mode=register"
              className="flex-1 py-2.5 text-center rounded-full bg-[#25D366] font-semibold"
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </>
  );
}

export function HomeFaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {faqs.map((faq, idx) => {
        const isOpen = openFaq === idx;
        return (
          <div
            key={faq.q}
            className="rounded-xl border border-[#E9EDEF] bg-[#F8F9FA] overflow-hidden"
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenFaq(isOpen ? null : idx)}
              className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 text-sm font-semibold text-[#111B21] hover:bg-black/[0.02] transition-colors"
            >
              <span>{faq.q}</span>
              <ChevronDown
                className={`w-4 h-4 text-[#54656F] shrink-0 transition-transform duration-200 ${
                  isOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-4 text-sm text-[#54656F] leading-relaxed">
                {faq.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function HomeContactForm() {
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [sendingInquiry, setSendingInquiry] = useState(false);
  const [inquiryFeedback, setInquiryFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim() || !contactMessage.trim()) {
      setInquiryFeedback({ type: "error", text: "Please fill in your name, email, and message." });
      return;
    }
    setSendingInquiry(true);
    setInquiryFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>("/api/contact-inquiry", {
        method: "POST",
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          message: contactMessage.trim(),
        }),
      });
      setInquiryFeedback({ type: "success", text: res.message });
      setContactName("");
      setContactEmail("");
      setContactMessage("");
    } catch (err: any) {
      setInquiryFeedback({ type: "error", text: err.message || "Unable to send inquiry." });
    } finally {
      setSendingInquiry(false);
    }
  };

  return (
    <form onSubmit={handleInquirySubmit} className="mt-6 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="contact-name" className="block text-xs font-medium text-[#54656F] mb-1">
            Full Name
          </label>
          <input
            id="contact-name"
            name="name"
            type="text"
            required
            autoComplete="name"
            placeholder="Jane Doe"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
          />
        </div>
        <div>
          <label htmlFor="contact-email" className="block text-xs font-medium text-[#54656F] mb-1">
            Work Email
          </label>
          <input
            id="contact-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="jane@company.com"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
          />
        </div>
      </div>
      <div>
        <label htmlFor="contact-message" className="block text-xs font-medium text-[#54656F] mb-1">
          Message
        </label>
        <textarea
          id="contact-message"
          name="message"
          rows={3}
          required
          placeholder="Tell us about your messaging volume or integration needs..."
          value={contactMessage}
          onChange={(e) => setContactMessage(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
        />
      </div>

      {inquiryFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={`p-3 rounded-lg text-xs font-medium ${
            inquiryFeedback.type === "success"
              ? "bg-[#E7FCE3] text-[#075E54]"
              : "bg-red-50 text-red-700"
          }`}
        >
          {inquiryFeedback.text}
        </div>
      )}

      <button
        type="submit"
        disabled={sendingInquiry}
        className="px-6 py-2.5 rounded-full bg-[#075E54] hover:bg-[#064e46] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 transition-colors"
      >
        <Send className="w-4 h-4" />
        <span>{sendingInquiry ? "Sending..." : "Send Inquiry"}</span>
      </button>
    </form>
  );
}
