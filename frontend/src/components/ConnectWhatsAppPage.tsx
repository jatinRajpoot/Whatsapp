"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  QrCode,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { apiRequest, getAuthToken, setAuthToken } from "@/lib/api";
import { UserAccount } from "@/types";
import { WhatsAppBrandLogo } from "./WhatsAppIcons";

const COUNTRIES = [
  { code: "US", name: "United States", dial: "+1", colors: ["#B22234", "#FFFFFF", "#3C3B6E"] },
  { code: "IN", name: "India", dial: "+91", colors: ["#FF9933", "#FFFFFF", "#138808"] },
  { code: "GB", name: "United Kingdom", dial: "+44", colors: ["#012169", "#FFFFFF", "#C8102E"] },
  { code: "AE", name: "United Arab Emirates", dial: "+971", colors: ["#00732F", "#FFFFFF", "#FF0000"] },
  { code: "DE", name: "Germany", dial: "+49", colors: ["#000000", "#DD0000", "#FFCE00"] },
  { code: "SG", name: "Singapore", dial: "+65", colors: ["#EF3340", "#FFFFFF", "#EF3340"] },
  { code: "BR", name: "Brazil", dial: "+55", colors: ["#009739", "#FEDD00", "#012169"] },
  { code: "FR", name: "France", dial: "+33", colors: ["#0055A4", "#FFFFFF", "#EF4135"] },
];

function CountryFlagBadge({ colors, code }: { colors: string[]; code: string }) {
  return (
    <svg
      width="20"
      height="14"
      viewBox="0 0 20 14"
      className="rounded-[2px] border border-black/15 shrink-0"
      aria-label={code}
    >
      <rect width="20" height="4.66" y="0" fill={colors[0]} />
      <rect width="20" height="4.66" y="4.66" fill={colors[1]} />
      <rect width="20" height="4.68" y="9.32" fill={colors[2]} />
    </svg>
  );
}

function DemoQrMatrix({ seed }: { seed: number }) {
  const size = 25;
  const cells: { x: number; y: number }[] = [];

  const isFinder = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= size - 7;
    const inBottomLeft = r >= size - 7 && c < 7;
    return inTopLeft || inTopRight || inBottomLeft;
  };

  const isFinderFilled = (r: number, c: number) => {
    const localR = r >= size - 7 ? r - (size - 7) : r;
    const localC = c >= size - 7 ? c - (size - 7) : c;
    if (localR === 0 || localR === 6 || localC === 0 || localC === 6) return true;
    if (localR >= 2 && localR <= 4 && localC >= 2 && localC <= 4) return true;
    return false;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Keep center clear for WhatsApp badge
      if (r >= 9 && r <= 15 && c >= 9 && c <= 15) continue;
      if (isFinder(r, c)) {
        if (isFinderFilled(r, c)) cells.push({ x: c, y: r });
      } else {
        const hash = ((r * 31 + c * 17 + seed * 13) * 2654435761) >>> 0;
        if (hash % 10 < 5) cells.push({ x: c, y: r });
      }
    }
  }

  return (
    <div className="relative p-3.5 bg-white rounded-2xl border border-[#E9EDEF] shadow-sm inline-flex items-center justify-center">
      <svg
        width="200"
        height="200"
        viewBox={`0 0 ${size} ${size}`}
        className="block"
        aria-label="WhatsApp Sandbox QR Code"
      >
        <rect width={size} height={size} fill="#FFFFFF" />
        {cells.map((cell, idx) => (
          <rect
            key={idx}
            x={cell.x}
            y={cell.y}
            width="0.92"
            height="0.92"
            rx="0.18"
            fill="#111B21"
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center border border-[#E9EDEF]">
          <WhatsAppBrandLogo size={30} />
        </div>
      </div>
    </div>
  );
}

export function ConnectWhatsAppPage({ initialMode = "login" }: { initialMode?: "login" | "register" }) {
  const router = useRouter();
  const [authTab, setAuthTab] = useState<"login" | "register">(initialMode);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Account auth fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // WhatsApp connection method switcher
  const [connectMethod, setConnectMethod] = useState<"phone" | "qr">("phone");

  // Option A: Phone Number & Meta Cloud API
  const [selectedCountry, setSelectedCountry] = useState(COUNTRIES[0]);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [connectLoading, setConnectLoading] = useState(false);
  const [connectStatus, setConnectStatus] = useState<{
    type: "error" | "success" | "info";
    text: string;
  } | null>(null);

  // QR countdown & seed for Demo QR preview
  const [qrCheckTime, setQrCheckTime] = useState(45);
  const [qrSeed, setQrSeed] = useState(1);
  const [qrScanned, setQrScanned] = useState(false);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    apiRequest<{ authenticated: boolean; user: UserAccount }>("/api/auth/me")
      .then(async (res) => {
        if (res.authenticated && res.user) {
          setCurrentUser(res.user);
          const params = new URLSearchParams(window.location.search);
          const oauthCode = params.get("code");
          if (oauthCode) {
            setConnectLoading(true);
            try {
              const exch = await apiRequest<{ ok: boolean; user: UserAccount }>(
                "/api/meta/oauth-exchange",
                {
                  method: "POST",
                  body: JSON.stringify({
                    code: oauthCode,
                    redirect_uri: `${window.location.origin}/connect`,
                  }),
                }
              );
              setCurrentUser(exch.user);
              setConnectStatus({
                type: "success",
                text: "Connected via Meta OAuth. Redirecting to dashboard...",
              });
              setTimeout(() => router.push("/dashboard"), 700);
            } catch (err: any) {
              setConnectStatus({ type: "error", text: err.message });
            } finally {
              setConnectLoading(false);
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => setCheckingAuth(false));
  }, [router]);

  useEffect(() => {
    if (connectMethod !== "qr") return;
    const t = setInterval(() => {
      setQrCheckTime((prev) => {
        if (prev <= 1) {
          setQrSeed((s) => s + 1);
          return 45;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [connectMethod]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!email.trim() || !password) {
      setAuthError("Email and password are required.");
      return;
    }
    if (authTab === "register" && (!name.trim() || password.length < 6)) {
      setAuthError("Full name and password (minimum 6 characters) are required.");
      return;
    }
    setAuthLoading(true);
    try {
      const endpoint = authTab === "login" ? "/api/auth/login" : "/api/auth/register";
      const res = await apiRequest<{ token: string; user: UserAccount }>(endpoint, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          phone: phoneNumber ? `${selectedCountry.dial}${phoneNumber}` : "",
        }),
      });
      setAuthToken(res.token);
      setCurrentUser(res.user);
    } catch (err: any) {
      setAuthError(err.message || "Authentication failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRequestOtp = async () => {
    setConnectStatus(null);
    const cleaned = phoneNumber.replace(/\D/g, "");
    if (cleaned.length < 6) {
      setConnectStatus({ type: "error", text: "Enter a valid phone number before requesting verification." });
      return;
    }
    setConnectLoading(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({
          phone_number_id: phoneNumberId.trim(),
          access_token: accessToken.trim(),
          code_method: "SMS",
        }),
      });
      setOtpRequested(true);
      setConnectStatus({ type: "success", text: res.message });
    } catch (err: any) {
      setConnectStatus({ type: "error", text: err.message });
    } finally {
      setConnectLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setConnectStatus(null);
    if (!otpCode.trim()) {
      setConnectStatus({ type: "error", text: "Enter the 6-digit OTP code." });
      return;
    }
    setConnectLoading(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({
          phone_number_id: phoneNumberId.trim(),
          access_token: accessToken.trim(),
          code: otpCode.trim(),
        }),
      });
      setConnectStatus({ type: "success", text: res.message });
    } catch (err: any) {
      setConnectStatus({ type: "error", text: err.message });
    } finally {
      setConnectLoading(false);
    }
  };

  const handleConnectLive = async () => {
    setConnectStatus(null);
    const cleaned = phoneNumber.replace(/\D/g, "");
    if (cleaned.length < 6) {
      setConnectStatus({ type: "error", text: "Enter a valid WhatsApp Business phone number." });
      return;
    }
    if (!phoneNumberId.trim() || !accessToken.trim()) {
      setConnectStatus({
        type: "error",
        text: "Phone Number ID and System User Access Token are required to verify a live Meta Cloud API account.",
      });
      return;
    }
    setConnectLoading(true);
    try {
      const res = await apiRequest<{ user: UserAccount; message: string }>(
        "/api/auth/connect-whatsapp",
        {
          method: "POST",
          body: JSON.stringify({
            mode: "live",
            phone: `${selectedCountry.dial}${cleaned}`,
            phone_number_id: phoneNumberId.trim(),
            waba_id: wabaId.trim(),
            access_token: accessToken.trim(),
          }),
        }
      );
      setCurrentUser(res.user);
      setConnectStatus({ type: "success", text: res.message });
      setTimeout(() => router.push("/dashboard"), 700);
    } catch (err: any) {
      setConnectStatus({ type: "error", text: err.message });
    } finally {
      setConnectLoading(false);
    }
  };

  const handleEnterDemoSandbox = async () => {
    setConnectLoading(true);
    setConnectStatus(null);
    try {
      const cleaned = phoneNumber.replace(/\D/g, "");
      const res = await apiRequest<{ user: UserAccount; message: string }>(
        "/api/auth/connect-whatsapp",
        {
          method: "POST",
          body: JSON.stringify({
            mode: "demo",
            phone: cleaned ? `${selectedCountry.dial}${cleaned}` : "",
          }),
        }
      );
      setCurrentUser(res.user);
      router.push("/dashboard");
    } catch (err: any) {
      setConnectStatus({ type: "error", text: err.message });
    } finally {
      setConnectLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] flex flex-col">
      {/* Top Bar */}
      <header className="bg-[#075E54] text-white h-[180px] px-4 sm:px-8 pt-6">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 text-white">
            <WhatsAppBrandLogo size={32} />
            <span className="font-semibold text-base">WhatsApp Business Automation</span>
          </Link>
          <Link
            href="/"
            className="text-xs font-medium text-white/90 hover:text-white flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Homepage</span>
          </Link>
        </div>
      </header>

      {/* Main Card Overlapping Top Green Band (WhatsApp Web classic layout) */}
      <main className="flex-1 px-4 pb-12 -mt-24">
        <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-xl border border-[#E9EDEF] overflow-hidden">
          {checkingAuth ? (
            <div className="p-12 text-center text-sm text-[#4A5861]">
              Verifying workspace session...
            </div>
          ) : !currentUser ? (
            /* STEP 1: WORKSPACE AUTHENTICATION */
            <div className="grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-5 bg-[#F8F9FA] p-6 sm:p-8 border-b md:border-b-0 md:border-r border-[#E9EDEF] flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="w-10 h-10 rounded-xl bg-[#075E54] text-white flex items-center justify-center">
                    <Lock className="w-5 h-5" />
                  </div>
                  <h1 className="text-xl font-semibold text-[#111B21]">
                    Sign in to Connect Your WhatsApp Business Account
                  </h1>
                  <p className="text-xs text-[#54656F] leading-relaxed">
                    Workspace authentication protects your Meta Cloud API credentials, contacts CRM, templates, and automation flows.
                  </p>
                  <div className="p-3.5 rounded-xl bg-white border border-[#E9EDEF] text-xs space-y-1.5">
                    <div className="font-semibold text-[#075E54]">Demo Workspace Account</div>
                    <div className="text-[#54656F]">
                      Email: <code className="text-[#111B21]">aarav.mehta@apexcommerce.io</code>
                    </div>
                    <div className="text-[#54656F]">
                      Password: <code className="text-[#111B21]">DemoPass@2026</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("login");
                        setEmail("aarav.mehta@apexcommerce.io");
                        setPassword("DemoPass@2026");
                      }}
                      className="mt-1 text-xs font-semibold text-[#075E54] hover:underline"
                    >
                      Fill Demo Credentials
                    </button>
                  </div>
                </div>
                <div className="text-[11px] text-[#4A5861] pt-6">
                  Step 1 of 2: Account Authentication
                </div>
              </div>

              <div className="md:col-span-7 p-6 sm:p-8">
                <div className="inline-flex rounded-lg bg-[#F0F2F5] p-1 mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab("login");
                      setAuthError(null);
                    }}
                    className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      authTab === "login" ? "bg-white text-[#075E54] shadow-sm" : "text-[#4A5861]"
                    }`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab("register");
                      setAuthError(null);
                    }}
                    className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      authTab === "register" ? "bg-white text-[#075E54] shadow-sm" : "text-[#4A5861]"
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleAuthSubmit} className="space-y-4">
                  {authTab === "register" && (
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-medium text-[#54656F] mb-1">
                        Full Name
                      </label>
                      <input
                        id="auth-name"
                        name="name"
                        type="text"
                        required
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                      />
                    </div>
                  )}
                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-medium text-[#54656F] mb-1">
                      Work Email
                    </label>
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-medium text-[#54656F] mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        required
                        autoComplete={authTab === "login" ? "current-password" : "new-password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#54656F] hover:text-[#111B21]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {authError && (
                    <div
                      role="alert"
                      aria-live="polite"
                      className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-2.5 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span>
                      {authLoading
                        ? "Authenticating..."
                        : authTab === "login"
                        ? "Continue to Connect WhatsApp"
                        : "Create Account & Continue"}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          ) : (
            /* STEP 2: CONNECT WHATSAPP BUSINESS (PHONE NUMBER / QR CODE SWITCHER) */
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E9EDEF]">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#075E54]">
                    <UserCheck className="w-4 h-4" />
                    <span>Signed in as {currentUser.name} ({currentUser.email})</span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-semibold text-[#111B21] mt-1">
                    Connect WhatsApp Business Account
                  </h1>
                </div>

                {/* Tab Switcher: Phone Number vs QR Code */}
                <div className="inline-flex rounded-xl bg-[#F0F2F5] p-1 border border-[#E9EDEF]">
                  <button
                    type="button"
                    onClick={() => setConnectMethod("phone")}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors ${
                      connectMethod === "phone"
                        ? "bg-white text-[#075E54] shadow-sm"
                        : "text-[#667781] hover:text-[#111B21]"
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Phone Number</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConnectMethod("qr")}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors ${
                      connectMethod === "qr"
                        ? "bg-white text-[#075E54] shadow-sm"
                        : "text-[#667781] hover:text-[#111B21]"
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>QR Code</span>
                  </button>
                </div>
              </div>

              {connectMethod === "phone" ? (
                /* OPTION A: PHONE NUMBER LOGIN + META CLOUD API */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 space-y-4">
                    <div>
                      <label htmlFor="connect-phone" className="block text-xs font-medium text-[#54656F] mb-1.5">
                        WhatsApp Business Phone Number
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex items-center border border-[#D1D7DB] rounded-lg px-2.5 bg-white">
                          <CountryFlagBadge
                            colors={selectedCountry.colors}
                            code={selectedCountry.code}
                          />
                          <select
                            id="connect-country"
                            aria-label="Country dialing code"
                            value={selectedCountry.code}
                            onChange={(e) => {
                              const found = COUNTRIES.find((c) => c.code === e.target.value);
                              if (found) setSelectedCountry(found);
                            }}
                            className="pl-2 pr-1 py-2 text-sm bg-transparent focus:outline-none flex-1"
                          >
                            {COUNTRIES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code} ({c.dial})
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          id="connect-phone"
                          name="phone"
                          type="tel"
                          autoComplete="tel-national"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="415 890 4420"
                          className="flex-1 px-3.5 py-2 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-[#F8F9FA] border border-[#E9EDEF] space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#111B21]">
                        <KeyRound className="w-4 h-4 text-[#075E54]" />
                        <span>Official Meta Cloud API Credentials (For Live Connection)</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="meta-phone-id" className="block text-[11px] font-medium text-[#54656F] mb-1">
                            Phone Number ID
                          </label>
                          <input
                            id="meta-phone-id"
                            type="text"
                            value={phoneNumberId}
                            onChange={(e) => setPhoneNumberId(e.target.value)}
                            placeholder="From Meta App Dashboard"
                            className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-xs font-mono bg-white"
                          />
                        </div>
                        <div>
                          <label htmlFor="meta-waba-id" className="block text-[11px] font-medium text-[#54656F] mb-1">
                            WABA ID (Optional)
                          </label>
                          <input
                            id="meta-waba-id"
                            type="text"
                            value={wabaId}
                            onChange={(e) => setWabaId(e.target.value)}
                            placeholder="WhatsApp Business Account ID"
                            className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-xs font-mono bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="meta-access-token" className="block text-[11px] font-medium text-[#54656F] mb-1">
                          System User Access Token
                        </label>
                        <input
                          id="meta-access-token"
                          type="password"
                          value={accessToken}
                          onChange={(e) => setAccessToken(e.target.value)}
                          placeholder="EAAG..."
                          className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-xs bg-white"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={connectLoading}
                          onClick={handleRequestOtp}
                          className="px-3 py-1.5 rounded-lg border border-[#D1D7DB] bg-white hover:bg-[#F0F2F5] text-xs font-medium text-[#111B21]"
                        >
                          Request Official Meta OTP
                        </button>
                        {otpRequested && (
                          <div className="flex items-center gap-2">
                            <input
                              id="meta-otp"
                              aria-label="6-digit OTP code"
                              type="text"
                              value={otpCode}
                              onChange={(e) => setOtpCode(e.target.value)}
                              placeholder="6-digit OTP"
                              className="w-28 px-2.5 py-1.5 rounded-lg border border-[#D1D7DB] text-xs"
                            />
                            <button
                              type="button"
                              onClick={handleVerifyOtp}
                              className="px-3 py-1.5 rounded-lg bg-[#075E54] text-white text-xs font-medium"
                            >
                              Verify OTP
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {connectStatus && (
                      <div
                        className={`p-3 rounded-lg text-xs flex items-start gap-2 border ${
                          connectStatus.type === "error"
                            ? "bg-red-50 border-red-200 text-red-700"
                            : connectStatus.type === "success"
                            ? "bg-[#E7FCE3] border-[#25D366]/40 text-[#075E54]"
                            : "bg-blue-50 border-blue-200 text-blue-700"
                        }`}
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{connectStatus.text}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={connectLoading}
                        onClick={handleConnectLive}
                        className="px-5 py-2.5 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Verify & Connect Live WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        disabled={connectLoading}
                        onClick={async () => {
                          setConnectLoading(true);
                          setConnectStatus(null);
                          try {
                            const res = await apiRequest<{ url: string }>(
                              `/api/meta/oauth-url?redirect_uri=${encodeURIComponent(
                                window.location.origin + "/connect"
                              )}`
                            );
                            window.location.href = res.url;
                          } catch (err: any) {
                            setConnectStatus({ type: "error", text: err.message });
                            setConnectLoading(false);
                          }
                        }}
                        className="px-4 py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#166fe5] text-white text-sm font-semibold"
                      >
                        Connect via Meta OAuth
                      </button>
                      <button
                        type="button"
                        disabled={connectLoading}
                        onClick={handleEnterDemoSandbox}
                        className="px-5 py-2.5 rounded-lg border border-[#D1D7DB] bg-white hover:bg-[#F0F2F5] text-[#111B21] text-sm font-medium"
                      >
                        Continue in Demo Sandbox Mode
                      </button>
                    </div>
                  </div>

                  {/* Right Connection Status Summary */}
                  <div className="lg:col-span-5 bg-[#F8F9FA] rounded-xl border border-[#E9EDEF] p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#667781]">
                        Connection Status
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          currentUser.whatsapp_connected
                            ? "bg-[#E7FCE3] text-[#075E54]"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {currentUser.whatsapp_connected
                          ? "Live Connected"
                          : "Not Connected to Live Number"}
                      </span>
                    </div>
                    <p className="text-xs text-[#54656F] leading-relaxed">
                      Live connection status activates only after Meta Graph API confirms your Phone Number ID and System User Access Token. If you are testing locally, choose <strong>Continue in Demo Sandbox Mode</strong> to explore all dashboard modules with clearly labeled sample data.
                    </p>
                    <div className="space-y-2 pt-2 border-t border-[#E9EDEF] text-xs text-[#54656F]">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#075E54]" />
                        <span>Official Meta WhatsApp Cloud API v20.0</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#075E54]" />
                        <span>Zero unofficial browser-session scraping</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* OPTION B: QR CODE LOGIN (DEMO SANDBOX QR + CLOUD API GUIDANCE) */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-5 flex flex-col items-center justify-center p-6 rounded-xl bg-[#F8F9FA] border border-[#E9EDEF] text-center">
                    <div className="mb-2 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                      Demo Sandbox QR Preview
                    </div>
                    <DemoQrMatrix seed={qrSeed} />
                    <div className="mt-4 flex items-center gap-2 text-xs text-[#667781]">
                      <span>QR refreshes in {qrCheckTime}s</span>
                      <button
                        type="button"
                        onClick={() => {
                          setQrSeed((s) => s + 1);
                          setQrCheckTime(45);
                        }}
                        className="p-1.5 rounded-md hover:bg-[#E9EDEF] text-[#075E54] flex items-center gap-1 font-medium"
                        title="Refresh QR code"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Refresh</span>
                      </button>
                    </div>
                    <div
                      className={`mt-2 px-3 py-1 rounded-full text-xs font-semibold ${
                        qrScanned
                          ? "bg-[#E7FCE3] text-[#075E54]"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {qrScanned
                        ? "Demo Sandbox Connected — Redirecting..."
                        : "Waiting for connection..."}
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-4">
                    <h2 className="text-lg font-semibold text-[#111B21]">
                      Link Using WhatsApp Linked Devices (Demo Preview)
                    </h2>
                    <ol className="text-sm text-[#54656F] space-y-2 list-decimal list-inside">
                      <li>Open WhatsApp on your phone.</li>
                      <li>Tap <strong>Menu</strong> or <strong>Settings</strong> and select <strong>Linked Devices</strong>.</li>
                      <li>Tap <strong>Link a device</strong> and point your phone at this screen.</li>
                    </ol>
                    <div className="p-3.5 rounded-xl bg-[#F0F2F5] border border-[#E9EDEF] text-xs text-[#54656F] leading-relaxed">
                      <strong className="text-[#111B21]">Note:</strong> This QR is for Demo Sandbox preview. For production messaging over the official Meta WhatsApp Cloud API, connect via <strong>Phone Number & Meta Cloud API</strong>.
                    </div>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <button
                        type="button"
                        disabled={connectLoading}
                        onClick={() => {
                          setQrScanned(true);
                          setTimeout(() => {
                            handleEnterDemoSandbox();
                          }, 550);
                        }}
                        className="px-5 py-2.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-[#111B21] text-sm font-semibold flex items-center gap-2"
                      >
                        <QrCode className="w-4 h-4" />
                        <span>Simulate Demo QR Scan & Connect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConnectMethod("phone")}
                        className="px-5 py-2.5 rounded-lg border border-[#D1D7DB] bg-white hover:bg-[#F0F2F5] text-[#111B21] text-sm font-medium"
                      >
                        Use Phone Number / Meta API
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
