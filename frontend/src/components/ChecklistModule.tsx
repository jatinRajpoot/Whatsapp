"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckSquare,
  History,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { apiRequest, getTodayISO } from "@/lib/api";
import { ChecklistHistoryDay, ChecklistItemConfig, DailyChecklistRow } from "@/types";

interface ChecklistModuleProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function ChecklistModule({ onNotify }: ChecklistModuleProps) {
  const [tab, setTab] = useState<"daily" | "history" | "manage">("daily");
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [items, setItems] = useState<DailyChecklistRow[]>([]);
  const [stats, setStats] = useState({ completed_count: 0, pending_count: 0, total_count: 0, completion_percentage: 0 });
  const [daySummary, setDaySummary] = useState({
    appointments_count: 0,
    tomorrow_appointments_count: 0,
    cancelled_rescheduled_count: 0,
    new_enquiries_count: 0,
    pending_payments_count: 0,
    feedback_pending_count: 0,
  });
  const [history, setHistory] = useState<ChecklistHistoryDay[]>([]);
  const [configItems, setConfigItems] = useState<ChecklistItemConfig[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("Operations");
  const [loading, setLoading] = useState(true);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        items: DailyChecklistRow[];
        completed_count: number;
        pending_count: number;
        total_count: number;
        completion_percentage: number;
        day_summary: typeof daySummary;
      }>(`/api/checklist/daily?date=${encodeURIComponent(selectedDate)}`);
      setItems(res.items);
      setStats({
        completed_count: res.completed_count,
        pending_count: res.pending_count,
        total_count: res.total_count,
        completion_percentage: res.completion_percentage,
      });
      setDaySummary(res.day_summary);
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedDate, onNotify]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiRequest<{ history: ChecklistHistoryDay[] }>("/api/checklist/history?days=14");
      setHistory(res.history);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  }, [onNotify]);

  const loadConfig = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: ChecklistItemConfig[] }>("/api/checklist/items");
      setConfigItems(res.items);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  }, [onNotify]);

  useEffect(() => {
    if (tab === "daily") loadDaily();
    if (tab === "history") loadHistory();
    if (tab === "manage") loadConfig();
  }, [tab, loadDaily, loadHistory, loadConfig]);

  const handleToggle = async (row: DailyChecklistRow) => {
    const nextVal = !row.is_completed;
    // Optimistic update then confirm with backend
    setItems((prev) =>
      prev.map((it) => (it.item_id === row.item_id ? { ...it, is_completed: nextVal } : it))
    );
    try {
      await apiRequest("/api/checklist/toggle", {
        method: "POST",
        body: JSON.stringify({
          item_id: row.item_id,
          date: selectedDate,
          is_completed: nextVal,
        }),
      });
      loadDaily();
    } catch (err: any) {
      onNotify("error", err.message);
      loadDaily();
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      await apiRequest("/api/checklist/items", {
        method: "POST",
        body: JSON.stringify({ title: newTitle.trim(), category: newCategory }),
      });
      setNewTitle("");
      onNotify("success", "Checklist item added.");
      loadConfig();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleDeactivateItem = async (id: number) => {
    try {
      await apiRequest(`/api/checklist/items/${id}`, { method: "DELETE" });
      onNotify("info", "Checklist item deactivated.");
      loadConfig();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <CheckSquare className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              Reception Daily Checklist
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              Auto-saving operational tasks with live clinic metrics and history
            </p>
          </div>
        </div>
        <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200 text-xs">
          <button
            type="button"
            onClick={() => setTab("daily")}
            className={`px-3 py-1.5 rounded-md font-semibold ${tab === "daily" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}
          >
            Daily
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1 ${tab === "history" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">History</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("manage")}
            className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1 ${tab === "manage" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Manage</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6">
        <div className="max-w-5xl mx-auto space-y-5">
          {tab === "daily" && (
            <>
              {/* Live Summary + Date Picker */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Completion Progress: {stats.completion_percentage}%
                    </div>
                    <div className="text-xs text-slate-500">
                      {stats.completed_count} completed • {stats.pending_count} pending • {stats.total_count} total tasks
                    </div>
                  </div>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium"
                  />
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-300"
                    style={{ width: `${stats.completion_percentage}%` }}
                  />
                </div>

                {/* Live Clinic Context Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Appointments</div>
                    <div className="font-bold text-slate-900 text-sm">{daySummary.appointments_count}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Tomorrow</div>
                    <div className="font-bold text-slate-900 text-sm">{daySummary.tomorrow_appointments_count}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Cancel/Resch.</div>
                    <div className="font-bold text-amber-700 text-sm">{daySummary.cancelled_rescheduled_count}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">New Enquiries</div>
                    <div className="font-bold text-blue-700 text-sm">{daySummary.new_enquiries_count}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Pending Pay</div>
                    <div className="font-bold text-red-600 text-sm">{daySummary.pending_payments_count}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Feedback Wait</div>
                    <div className="font-bold text-purple-700 text-sm">{daySummary.feedback_pending_count}</div>
                  </div>
                </div>
              </div>

              {/* Checklist Tasks */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100">
                {loading ? (
                  <div className="p-8 text-center text-sm text-slate-500">Loading checklist...</div>
                ) : (
                  items.map((row) => (
                    <label
                      key={row.item_id}
                      className={`px-5 py-3.5 flex items-start gap-3.5 cursor-pointer transition-colors hover:bg-slate-50 ${
                        row.is_completed ? "bg-emerald-50/30" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={row.is_completed}
                        onChange={() => handleToggle(row)}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-medium ${
                              row.is_completed ? "line-through text-slate-400" : "text-slate-900"
                            }`}
                          >
                            {row.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                            {row.category}
                          </span>
                        </div>
                        {row.description && (
                          <div className="text-xs text-slate-500 mt-0.5">{row.description}</div>
                        )}
                      </div>
                      {row.is_completed && row.completed_by && (
                        <div className="text-[11px] text-emerald-700 shrink-0 text-right">
                          <div className="font-semibold">Done</div>
                          <div className="text-[10px] text-slate-500">{row.completed_by}</div>
                        </div>
                      )}
                    </label>
                  ))
                )}
              </div>
            </>
          )}

          {tab === "history" && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-900">
                14-Day Completion History
              </div>
              <div className="divide-y divide-slate-100">
                {history.map((h) => (
                  <div key={h.date} className="px-5 py-3 flex items-center gap-4 text-xs">
                    <div className="font-mono font-semibold text-slate-700 w-28 shrink-0">{h.date}</div>
                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          h.percentage >= 80 ? "bg-emerald-500" : h.percentage >= 40 ? "bg-indigo-500" : "bg-amber-500"
                        }`}
                        style={{ width: `${h.percentage}%` }}
                      />
                    </div>
                    <div className="w-28 text-right shrink-0">
                      <span className="font-bold text-slate-900">{h.percentage}%</span>{" "}
                      <span className="text-slate-500">({h.completed}/{h.total})</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "manage" && (
            <div className="space-y-4">
              <form
                onSubmit={handleAddItem}
                className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 text-xs"
              >
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="New checklist task title..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="Scheduling">Scheduling</option>
                  <option value="Attendance">Attendance</option>
                  <option value="Staffing">Staffing</option>
                  <option value="Billing">Billing</option>
                  <option value="Enquiries">Enquiries</option>
                  <option value="Communication">Communication</option>
                  <option value="Quality">Quality</option>
                  <option value="Operations">Operations</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Task</span>
                </button>
              </form>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100">
                {configItems.map((c) => (
                  <div key={c.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className={`font-medium ${c.is_active ? "text-slate-900" : "line-through text-slate-400"}`}>
                        {c.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.category} • {c.is_active ? "Active" : "Inactive"}
                      </div>
                    </div>
                    {c.is_active && (
                      <button
                        type="button"
                        onClick={() => handleDeactivateItem(c.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                        title="Deactivate task"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
