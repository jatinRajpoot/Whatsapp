"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BarChart3, Download, TrendingUp } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { Automation, Campaign, DailyMetric } from "@/types";

interface AnalyticsModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

interface AnalyticsPayload {
  summary: {
    total_sent: number;
    delivery_rate: number;
    read_rate: number;
    reply_rate: number;
    failure_rate: number;
  };
  timeseries: DailyMetric[];
  campaigns: Campaign[];
  automations: Automation[];
}

export function AnalyticsModule({ onNotify }: AnalyticsModuleProps) {
  const [days, setDays] = useState<7 | 14>(14);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<AnalyticsPayload>(`/api/analytics?days=${days}`)
      .then((res) => setData(res))
      .catch((err) => onNotify("error", err.message))
      .finally(() => setLoading(false));
  }, [days]);

  const svgPoints = useMemo(() => {
    if (!data?.timeseries.length) return { sentPath: "", areaPath: "", readPath: "", maxVal: 100 };
    const ts = data.timeseries;
    const maxVal = Math.max(...ts.map((d) => d.messages_sent), 100);
    const w = 700;
    const h = 190;
    const padX = 24;
    const padY = 16;

    const coords = (getter: (m: DailyMetric) => number) =>
      ts.map((m, idx) => {
        const x = padX + (idx / Math.max(1, ts.length - 1)) * (w - padX * 2);
        const y = h - padY - (getter(m) / maxVal) * (h - padY * 2);
        return { x, y };
      });

    const sCoords = coords((m) => m.messages_sent);
    const rCoords = coords((m) => m.read);

    const sentPath = sCoords
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${sentPath} L ${sCoords[sCoords.length - 1].x.toFixed(1)} ${
      h - padY
    } L ${sCoords[0].x.toFixed(1)} ${h - padY} Z`;
    const readPath = rCoords
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

    return { sentPath, areaPath, readPath, maxVal };
  }, [data]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ["Date", "Messages Sent", "Messages Received", "Delivered", "Read", "Replied", "Failed", "Automated"],
      ...data.timeseries.map((d) => [
        d.date_iso,
        d.messages_sent,
        d.messages_received,
        d.delivered,
        d.read,
        d.replied,
        d.failed,
        d.automation_triggered,
      ]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `whatsapp_analytics_${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("success", "Analytics report exported");
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">
              Analytics & Reports
            </h1>
            <p className="text-xs text-[#667781] hidden sm:block">
              Delivery performance, read engagement, campaign ROI, and automation efficiency
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#F0F2F5] p-1 border border-[#E9EDEF]">
            {([7, 14] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-3 py-1 rounded-md text-xs font-semibold ${
                  days === d ? "bg-white text-[#075E54] shadow-sm" : "text-[#667781]"
                }`}
              >
                Last {d} Days
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="px-3 py-2 rounded-lg border border-[#D1D7DB] bg-white hover:bg-[#F0F2F5] text-xs font-medium text-[#111B21] flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 pb-20 md:pb-6">
        {loading || !data ? (
          <div className="p-10 text-center text-sm text-[#667781]">Loading analytics...</div>
        ) : (
          <>
            {/* Top Rate Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: "Delivery Rate",
                  value: `${data.summary.delivery_rate}%`,
                  bar: data.summary.delivery_rate,
                  color: "#25D366",
                  note: `${data.summary.total_sent.toLocaleString()} total sent`,
                },
                {
                  label: "Read Rate",
                  value: `${data.summary.read_rate}%`,
                  bar: data.summary.read_rate,
                  color: "#027EB5",
                  note: "Verified blue-tick reads",
                },
                {
                  label: "Reply Rate",
                  value: `${data.summary.reply_rate}%`,
                  bar: data.summary.reply_rate,
                  color: "#075E54",
                  note: "Customer engagement rate",
                },
                {
                  label: "Failure Rate",
                  value: `${data.summary.failure_rate}%`,
                  bar: data.summary.failure_rate,
                  color: "#EF4444",
                  note: "Undelivered or opted-out",
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-white rounded-xl border border-[#E9EDEF] p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#667781]">{stat.label}</span>
                    <TrendingUp className="w-4 h-4 text-[#075E54]" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-[#111B21]">{stat.value}</div>
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#F0F2F5] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.min(100, stat.bar)}%`, backgroundColor: stat.color }}
                    />
                  </div>
                  <div className="mt-2 text-[11px] text-[#667781]">{stat.note}</div>
                </div>
              ))}
            </div>

            {/* Messages Sent Over Time SVG Area Chart */}
            <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#111B21]">
                    Messages Sent & Read Over Time
                  </h2>
                  <p className="text-xs text-[#667781]">
                    Daily messaging throughput compared against customer read receipts
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#54656F]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#075E54]" />
                    Messages Sent
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#25D366]" />
                    Read Receipts
                  </span>
                </div>
              </div>

              <div className="w-full overflow-x-auto">
                <svg viewBox="0 0 700 210" className="w-full h-56 min-w-[520px]">
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                    const y = 16 + ratio * (190 - 32);
                    return (
                      <line
                        key={idx}
                        x1="24"
                        y1={y}
                        x2="676"
                        y2={y}
                        stroke="#E9EDEF"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  <path d={svgPoints.areaPath} fill="#075E54" fillOpacity="0.09" />
                  <path d={svgPoints.sentPath} fill="none" stroke="#075E54" strokeWidth="2.5" />
                  <path d={svgPoints.readPath} fill="none" stroke="#25D366" strokeWidth="2.2" />
                  {data.timeseries.map((d, idx) => {
                    const x =
                      24 + (idx / Math.max(1, data.timeseries.length - 1)) * (700 - 48);
                    return (
                      <text
                        key={d.date_iso}
                        x={x}
                        y="204"
                        textAnchor="middle"
                        fontSize="10"
                        fill="#667781"
                      >
                        {d.date_label}
                      </text>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Campaign & Automation Performance Tables */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl border border-[#E9EDEF] shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E9EDEF]">
                  <h2 className="text-sm font-semibold text-[#111B21]">Campaign Performance</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-[#F8F9FA] border-b border-[#E9EDEF] text-[#667781] uppercase">
                        <th className="py-2.5 px-4">Campaign</th>
                        <th className="py-2.5 px-4">Sent</th>
                        <th className="py-2.5 px-4">Delivery %</th>
                        <th className="py-2.5 px-4">Read %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F2F5]">
                      {data.campaigns.map((c) => {
                        const delivPct = c.sent_count
                          ? Math.round((c.delivered_count / c.sent_count) * 100)
                          : 0;
                        const readPct = c.delivered_count
                          ? Math.round((c.read_count / c.delivered_count) * 100)
                          : 0;
                        return (
                          <tr key={c.id}>
                            <td className="py-3 px-4 font-medium text-[#111B21]">{c.name}</td>
                            <td className="py-3 px-4 text-[#667781]">{c.sent_count}</td>
                            <td className="py-3 px-4 text-[#075E54] font-semibold">{delivPct}%</td>
                            <td className="py-3 px-4 text-[#027EB5] font-semibold">{readPct}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#E9EDEF] shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E9EDEF]">
                  <h2 className="text-sm font-semibold text-[#111B21]">Automation Performance</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-[#F8F9FA] border-b border-[#E9EDEF] text-[#667781] uppercase">
                        <th className="py-2.5 px-4">Workflow</th>
                        <th className="py-2.5 px-4">Triggers</th>
                        <th className="py-2.5 px-4">Completion</th>
                        <th className="py-2.5 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F2F5]">
                      {data.automations.map((a) => {
                        const pct = a.executions_count
                          ? Math.round((a.success_count / a.executions_count) * 100)
                          : 100;
                        return (
                          <tr key={a.id}>
                            <td className="py-3 px-4 font-medium text-[#111B21]">{a.name}</td>
                            <td className="py-3 px-4 text-[#667781]">
                              {a.executions_count.toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-[#075E54] font-semibold">{pct}%</td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  a.is_active
                                    ? "bg-[#E7FCE3] text-[#075E54]"
                                    : "bg-[#F0F2F5] text-[#667781]"
                                }`}
                              >
                                {a.is_active ? "Active" : "Paused"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
