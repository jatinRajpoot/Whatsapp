"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  GitBranch,
  Link2,
  List,
  MessageSquare,
  MousePointerClick,
  Play,
  Plus,
  Save,
  Send,
  Tag,
  Trash2,
  Users,
  Workflow as WorkflowIcon,
  X,
  Zap,
} from "lucide-react";
import { apiRequest, formatListTimestamp, formatTime } from "@/lib/api";
import {
  ActivityLog,
  Automation,
  DailyMetric,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeType,
} from "@/types";

interface AutomationSuiteProps {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

interface DashboardPayload {
  kpis: {
    total_messages_sent: number;
    total_messages_received: number;
    active_campaigns: number;
    total_contacts: number;
    successful_deliveries: number;
    failed_messages: number;
    active_automations: number;
    delivery_rate: number;
  };
  chart_data: DailyMetric[];
  recent_activity: ActivityLog[];
  top_automations: Automation[];
}

const NODE_META: Record<
  WorkflowNodeType,
  { title: string; color: string; bg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  trigger: { title: "Trigger", color: "#075E54", bg: "#E7FCE3", icon: Zap },
  message: { title: "Send Message", color: "#128C7E", bg: "#E6F4F1", icon: MessageSquare },
  delay: { title: "Delay", color: "#B7791F", bg: "#FEF3C7", icon: Clock },
  condition: { title: "Condition", color: "#553C9A", bg: "#EDE9FE", icon: GitBranch },
  interactive_buttons: { title: "Quick Buttons", color: "#027EB5", bg: "#E0F2FE", icon: MousePointerClick },
  interactive_list: { title: "List Message", color: "#2B6CB0", bg: "#DBEAFE", icon: List },
  tag_contact: { title: "Tag Contact", color: "#2F855A", bg: "#DCFCE7", icon: Tag },
};

const WORKFLOW_PRESETS = [
  {
    id: "welcome",
    name: "Welcome Message Automation",
    category: "welcome",
    trigger_type: "welcome",
    trigger_keywords: ["hi", "hello", "start"],
    description: "Greets first-time contacts immediately with an introductory message.",
  },
  {
    id: "auto_reply",
    name: "Instant Auto-Reply",
    category: "auto_reply",
    trigger_type: "all_messages",
    trigger_keywords: [],
    description: "Sends an acknowledgment message to every incoming inquiry.",
  },
  {
    id: "keyword",
    name: "Keyword-Based Reply",
    category: "keyword",
    trigger_type: "keyword",
    trigger_keywords: ["catalog", "brochure", "pricing"],
    description: "Matches customer keywords and responds with targeted product info.",
  },
  {
    id: "away",
    name: "Away Message Flow",
    category: "away",
    trigger_type: "away",
    trigger_keywords: ["urgent", "afterhours"],
    description: "Informs customers of business hours and expected SLA outside working hours.",
  },
  {
    id: "follow_up",
    name: "Follow-Up Sequence",
    category: "follow_up",
    trigger_type: "keyword",
    trigger_keywords: ["order", "quote"],
    description: "Waits a configured delay and dispatches a follow-up check-in message.",
  },
  {
    id: "support",
    name: "Customer Support Triage",
    category: "support",
    trigger_type: "keyword",
    trigger_keywords: ["help", "support", "issue"],
    description: "Presents interactive support buttons and tags the contact for agent routing.",
  },
  {
    id: "conditional",
    name: "Conditional Routing Flow",
    category: "conditional",
    trigger_type: "conditional",
    trigger_keywords: ["enterprise", "plan"],
    description: "Branches conversation paths using True/False keyword conditions.",
  },
];

export function AutomationSuite({ onNotify }: AutomationSuiteProps) {
  const [activeTab, setActiveTab] = useState<"dashboard" | "builder">("dashboard");
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [loading, setLoading] = useState(true);

  // Builder state
  const [selectedAutoId, setSelectedAutoId] = useState<number | null>(null);
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [edges, setEdges] = useState<WorkflowEdge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Drag state
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ nodeId: string; offsetX: number; offsetY: number } | null>(null);

  // Create modal & test drawer
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newAutoName, setNewAutoName] = useState("");
  const [newAutoPreset, setNewAutoPreset] = useState(WORKFLOW_PRESETS[0].id);
  const [testInput, setTestInput] = useState("Hi, I need enterprise pricing");
  const [testResults, setTestResults] = useState<{ node: string; type: string; output: string }[] | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [dashRes, autoRes] = await Promise.all([
        apiRequest<DashboardPayload>("/api/dashboard"),
        apiRequest<{ automations: Automation[] }>("/api/automations"),
      ]);
      setDashboard(dashRes);
      setAutomations(autoRes.automations);
      if (autoRes.automations.length > 0 && selectedAutoId === null) {
        const first = autoRes.automations[0];
        setSelectedAutoId(first.id);
        setNodes(first.nodes);
        setEdges(first.edges);
        setSelectedNodeId(first.nodes[0]?.id || null);
      }
    } catch (err: any) {
      onNotify("error", err.message || "Failed to load automation data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selectedAutomation = useMemo(
    () => automations.find((a) => a.id === selectedAutoId) || null,
    [automations, selectedAutoId]
  );

  const selectWorkflow = (auto: Automation) => {
    setSelectedAutoId(auto.id);
    setNodes(auto.nodes || []);
    setEdges(auto.edges || []);
    setSelectedNodeId(auto.nodes?.[0]?.id || null);
    setConnectSourceId(null);
    setTestResults(null);
  };

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const handleToggleActive = async (auto: Automation) => {
    try {
      const res = await apiRequest<{ automation: Automation }>(`/api/automations/${auto.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: !auto.is_active }),
      });
      setAutomations((prev) => prev.map((a) => (a.id === auto.id ? res.automation : a)));
      onNotify(
        "success",
        `"${auto.name}" ${res.automation.is_active ? "enabled" : "disabled"}`
      );
      loadAll();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleSaveWorkflow = async (publish = true) => {
    if (!selectedAutomation) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ automation: Automation }>(
        `/api/automations/${selectedAutomation.id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            nodes,
            edges,
            is_published: publish,
          }),
        }
      );
      setAutomations((prev) =>
        prev.map((a) => (a.id === res.automation.id ? res.automation : a))
      );
      onNotify("success", publish ? "Workflow saved and published" : "Workflow draft saved");
    } catch (err: any) {
      onNotify("error", err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAutomation = async () => {
    const preset = WORKFLOW_PRESETS.find((p) => p.id === newAutoPreset) || WORKFLOW_PRESETS[0];
    const name = newAutoName.trim() || preset.name;
    try {
      const res = await apiRequest<{ automation: Automation }>("/api/automations", {
        method: "POST",
        body: JSON.stringify({
          name,
          description: preset.description,
          category: preset.category,
          trigger_type: preset.trigger_type,
          trigger_keywords: preset.trigger_keywords,
          is_active: true,
          is_published: true,
        }),
      });
      setAutomations((prev) => [...prev, res.automation]);
      selectWorkflow(res.automation);
      setCreateModalOpen(false);
      setNewAutoName("");
      setActiveTab("builder");
      onNotify("success", `Workflow "${res.automation.name}" created`);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleDeleteAutomation = async (id: number) => {
    try {
      await apiRequest(`/api/automations/${id}`, { method: "DELETE" });
      const remaining = automations.filter((a) => a.id !== id);
      setAutomations(remaining);
      if (selectedAutoId === id) {
        if (remaining[0]) selectWorkflow(remaining[0]);
        else {
          setSelectedAutoId(null);
          setNodes([]);
          setEdges([]);
        }
      }
      onNotify("info", "Workflow deleted");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  // Drag-and-drop node positioning
  const handleNodePointerDown = (e: React.PointerEvent, node: WorkflowNode) => {
    e.stopPropagation();
    if (connectSourceId && connectSourceId !== node.id) {
      const exists = edges.some((ed) => ed.source === connectSourceId && ed.target === node.id);
      if (!exists) {
        const sourceNode = nodes.find((n) => n.id === connectSourceId);
        const condBranch =
          sourceNode?.type === "condition"
            ? edges.some((ed) => ed.source === connectSourceId && ed.condition === "true")
              ? "false"
              : "true"
            : undefined;
        setEdges((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            source: connectSourceId,
            target: node.id,
            condition: condBranch,
            label: condBranch ? (condBranch === "true" ? "True" : "False") : undefined,
          },
        ]);
      }
      setConnectSourceId(null);
      return;
    }

    setSelectedNodeId(node.id);
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scrollLeft = canvasRef.current?.scrollLeft || 0;
    const scrollTop = canvasRef.current?.scrollTop || 0;
    dragRef.current = {
      nodeId: node.id,
      offsetX: e.clientX - rect.left + scrollLeft - node.x,
      offsetY: e.clientY - rect.top + scrollTop - node.y,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const scrollLeft = canvasRef.current.scrollLeft;
    const scrollTop = canvasRef.current.scrollTop;
    const nextX = Math.max(20, Math.round(e.clientX - rect.left + scrollLeft - dragRef.current.offsetX));
    const nextY = Math.max(20, Math.round(e.clientY - rect.top + scrollTop - dragRef.current.offsetY));
    const targetId = dragRef.current.nodeId;
    setNodes((prev) =>
      prev.map((n) => (n.id === targetId ? { ...n, x: nextX, y: nextY } : n))
    );
  };

  const handleCanvasPointerUp = () => {
    dragRef.current = null;
  };

  const addNodeToCanvas = (type: WorkflowNodeType) => {
    const id = `n_${Date.now()}`;
    const anchor = selectedNode || nodes[nodes.length - 1];
    const x = anchor ? anchor.x + 280 : 100;
    const y = anchor ? anchor.y : 140;

    const defaults: Record<WorkflowNodeType, { label: string; data: Record<string, any> }> = {
      trigger: { label: "Trigger Event", data: { trigger: "keyword", keywords: "hello" } },
      message: { label: "Send Message", data: { text: "Hello {{name}}, here is an update on your request." } },
      delay: { label: "Wait Delay", data: { duration: 10, unit: "minutes" } },
      condition: { label: "Keyword Condition", data: { contains: "enterprise" } },
      interactive_buttons: {
        label: "Interactive Buttons",
        data: {
          header: "Choose an option",
          body: "Please select one of the quick actions below:",
          footer: "Automated Reply",
          buttons: [
            { id: "b1", title: "Option One" },
            { id: "b2", title: "Speak to Agent" },
          ],
        },
      },
      interactive_list: {
        label: "Interactive List",
        data: {
          header: "Service Menu",
          body: "Select a service category from the menu:",
          footer: "WhatsApp Interactive List",
          button_label: "Open Menu",
          sections: [
            {
              title: "Available Services",
              rows: [
                { id: "r1", title: "Product Demo", description: "Schedule a 30-min walkthrough" },
                { id: "r2", title: "Technical Support", description: "Connect with engineering" },
              ],
            },
          ],
        },
      },
      tag_contact: { label: "Tag Contact", data: { tag: "Engaged" } },
    };

    const newNode: WorkflowNode = {
      id,
      type,
      label: defaults[type].label,
      x,
      y,
      data: defaults[type].data,
    };

    setNodes((prev) => [...prev, newNode]);
    if (anchor) {
      setEdges((prev) => [
        ...prev,
        { id: `e_${Date.now()}`, source: anchor.id, target: id },
      ]);
    }
    setSelectedNodeId(id);
  };

  const updateSelectedNode = (patch: Partial<WorkflowNode>, dataPatch?: Record<string, any>) => {
    if (!selectedNodeId) return;
    setNodes((prev) =>
      prev.map((n) =>
        n.id === selectedNodeId
          ? {
              ...n,
              ...patch,
              data: dataPatch ? { ...n.data, ...dataPatch } : n.data,
            }
          : n
      )
    );
  };

  const removeNode = (id: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== id));
    setEdges((prev) => prev.filter((e) => e.source !== id && e.target !== id));
    if (selectedNodeId === id) setSelectedNodeId(null);
  };

  const runTestSimulation = async () => {
    if (!selectedAutomation) return;
    try {
      await handleSaveWorkflow(selectedAutomation.is_published);
      const res = await apiRequest<{ matched: boolean; steps: { node: string; type: string; output: string }[] }>(
        `/api/automations/${selectedAutomation.id}/test`,
        {
          method: "POST",
          body: JSON.stringify({ message: testInput }),
        }
      );
      setTestResults(res.steps);
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const maxChartVal = useMemo(() => {
    if (!dashboard?.chart_data.length) return 100;
    return Math.max(...dashboard.chart_data.map((d) => Math.max(d.messages_sent, d.messages_received)), 100);
  }, [dashboard]);

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      {/* Top Sub-Header */}
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
            <WorkflowIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">
              Automation Studio
            </h1>
            <p className="text-xs text-[#667781] hidden sm:block">
              Monitor automated message throughput and build visual customer journeys
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#F0F2F5] p-1 border border-[#E9EDEF]">
            <button
              type="button"
              onClick={() => setActiveTab("dashboard")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeTab === "dashboard"
                  ? "bg-white text-[#075E54] shadow-sm"
                  : "text-[#667781] hover:text-[#111B21]"
              }`}
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("builder")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeTab === "builder"
                  ? "bg-white text-[#075E54] shadow-sm"
                  : "text-[#667781] hover:text-[#111B21]"
              }`}
            >
              Workflow Builder
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New Automation</span>
          </button>
        </div>
      </header>

      {loading && !dashboard ? (
        <div className="flex-1 flex items-center justify-center text-sm text-[#667781]">
          Loading automation metrics and workflows...
        </div>
      ) : activeTab === "dashboard" && dashboard ? (
        /* AUTOMATION DASHBOARD VIEW */
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 pb-20 md:pb-6">
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {[
              {
                label: "Total Messages Sent",
                value: dashboard.kpis.total_messages_sent.toLocaleString(),
                sub: "+12.4% vs prior 14d",
                icon: Send,
                accent: "text-[#075E54] bg-[#E7FCE3]",
              },
              {
                label: "Messages Received",
                value: dashboard.kpis.total_messages_received.toLocaleString(),
                sub: "Inbound replies",
                icon: MessageSquare,
                accent: "text-[#128C7E] bg-[#E6F4F1]",
              },
              {
                label: "Active Campaigns",
                value: dashboard.kpis.active_campaigns.toLocaleString(),
                sub: `${dashboard.kpis.active_automations} workflows active`,
                icon: Activity,
                accent: "text-[#027EB5] bg-[#E0F2FE]",
              },
              {
                label: "Total Contacts",
                value: dashboard.kpis.total_contacts.toLocaleString(),
                sub: "Opted-in CRM records",
                icon: Users,
                accent: "text-[#553C9A] bg-[#EDE9FE]",
              },
              {
                label: "Successful Deliveries",
                value: dashboard.kpis.successful_deliveries.toLocaleString(),
                sub: `${dashboard.kpis.delivery_rate}% delivery rate`,
                icon: CheckCircle2,
                accent: "text-[#25D366] bg-[#E7FCE3]",
              },
              {
                label: "Failed Messages",
                value: dashboard.kpis.failed_messages.toLocaleString(),
                sub: "Requires number check",
                icon: AlertTriangle,
                accent: "text-red-600 bg-red-50",
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  className="bg-white rounded-xl border border-[#E9EDEF] p-4 shadow-sm flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#667781]">{kpi.label}</span>
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${kpi.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3 text-2xl font-bold text-[#111B21]">{kpi.value}</div>
                  <div className="mt-1 text-[11px] text-[#667781]">{kpi.sub}</div>
                </div>
              );
            })}
          </div>

          {/* Performance Chart + Top Workflows */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-sm font-semibold text-[#111B21]">
                    Automation & Messaging Volume (14 Days)
                  </h2>
                  <p className="text-xs text-[#667781]">
                    Daily outbound messages, inbound responses, and automated executions
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#54656F]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#075E54]" />
                    Sent
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#25D366]" />
                    Automated
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#CBD5E1]" />
                    Received
                  </span>
                </div>
              </div>

              <div className="h-60 flex items-end gap-2 pt-4 border-b border-[#E9EDEF]">
                {dashboard.chart_data.map((d) => {
                  const sentH = Math.max(8, Math.round((d.messages_sent / maxChartVal) * 180));
                  const autoH = Math.max(6, Math.round((d.automation_triggered / maxChartVal) * 180));
                  const recvH = Math.max(6, Math.round((d.messages_received / maxChartVal) * 180));
                  return (
                    <div
                      key={d.date_iso}
                      className="flex-1 flex flex-col items-center gap-1.5 group relative"
                    >
                      <div className="w-full flex items-end justify-center gap-0.5 h-[185px]">
                        <div
                          style={{ height: `${sentH}px` }}
                          className="w-2.5 sm:w-3 rounded-t bg-[#075E54] transition-all group-hover:opacity-85"
                          title={`${d.date_label}: ${d.messages_sent} sent`}
                        />
                        <div
                          style={{ height: `${autoH}px` }}
                          className="w-2.5 sm:w-3 rounded-t bg-[#25D366] transition-all group-hover:opacity-85"
                          title={`${d.date_label}: ${d.automation_triggered} automated`}
                        />
                        <div
                          style={{ height: `${recvH}px` }}
                          className="w-2.5 sm:w-3 rounded-t bg-[#CBD5E1] transition-all group-hover:opacity-85"
                          title={`${d.date_label}: ${d.messages_received} received`}
                        />
                      </div>
                      <span className="text-[10px] text-[#667781] truncate max-w-full">
                        {d.date_label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Workflows Summary */}
            <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-[#111B21]">Active Workflows</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("builder")}
                  className="text-xs font-medium text-[#075E54] hover:underline"
                >
                  Open Builder
                </button>
              </div>
              <div className="space-y-3 flex-1 overflow-y-auto">
                {automations.map((auto) => {
                  const rate = auto.executions_count
                    ? Math.round((auto.success_count / auto.executions_count) * 100)
                    : 100;
                  return (
                    <div
                      key={auto.id}
                      className="p-3 rounded-lg border border-[#E9EDEF] hover:border-[#075E54]/40 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            selectWorkflow(auto);
                            setActiveTab("builder");
                          }}
                          className="text-sm font-medium text-[#111B21] hover:text-[#075E54] text-left truncate"
                        >
                          {auto.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(auto)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                            auto.is_active
                              ? "bg-[#E7FCE3] text-[#075E54]"
                              : "bg-[#F0F2F5] text-[#667781]"
                          }`}
                        >
                          {auto.is_active ? "Active" : "Paused"}
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-[#667781]">
                        <span>{auto.executions_count.toLocaleString()} runs</span>
                        <span>{rate}% completion</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Recent Activity Feed */}
          <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-[#111B21] mb-4">Recent Activity Log</h2>
            <div className="divide-y divide-[#F0F2F5]">
              {dashboard.recent_activity.map((act) => (
                <div key={act.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                        act.status === "success"
                          ? "bg-[#25D366]"
                          : act.status === "warning"
                          ? "bg-amber-500"
                          : act.status === "error"
                          ? "bg-red-500"
                          : "bg-[#027EB5]"
                      }`}
                    />
                    <div>
                      <div className="text-sm font-medium text-[#111B21]">{act.title}</div>
                      <div className="text-xs text-[#667781] mt-0.5">{act.description}</div>
                    </div>
                  </div>
                  <div className="text-xs text-[#667781] whitespace-nowrap">
                    {formatListTimestamp(act.created_at)} {formatTime(act.created_at)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* VISUAL DRAG-AND-DROP WORKFLOW BUILDER */
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Workflows Sidebar */}
          <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#E9EDEF] flex flex-col shrink-0 max-h-48 lg:max-h-none overflow-y-auto">
            <div className="px-4 py-3 border-b border-[#E9EDEF] flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#667781]">
                Workflows ({automations.length})
              </span>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="text-xs font-medium text-[#075E54] hover:underline"
              >
                + New
              </button>
            </div>
            <div className="p-2 space-y-1">
              {automations.map((auto) => {
                const isSel = auto.id === selectedAutoId;
                return (
                  <div
                    key={auto.id}
                    onClick={() => selectWorkflow(auto)}
                    className={`p-2.5 rounded-lg cursor-pointer transition-colors border ${
                      isSel
                        ? "bg-[#E7FCE3]/60 border-[#075E54]/40"
                        : "border-transparent hover:bg-[#F0F2F5]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111B21] truncate">
                        {auto.name}
                      </span>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          auto.is_active ? "bg-[#25D366]" : "bg-[#CBD5E1]"
                        }`}
                      />
                    </div>
                    <div className="text-[11px] text-[#667781] mt-0.5 capitalize">
                      {auto.category.replace("_", " ")} • {auto.nodes.length} nodes
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Center Interactive Canvas */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {selectedAutomation ? (
              <>
                {/* Builder Toolbar */}
                <div className="px-4 py-2.5 bg-white border-b border-[#E9EDEF] flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[#111B21]">
                      {selectedAutomation.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(selectedAutomation)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        selectedAutomation.is_active
                          ? "bg-[#E7FCE3] text-[#075E54] border-[#25D366]/40"
                          : "bg-[#F0F2F5] text-[#667781] border-[#D1D7DB]"
                      }`}
                    >
                      {selectedAutomation.is_active ? "Enabled" : "Disabled"}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        { type: "message", label: "Message" },
                        { type: "delay", label: "Delay" },
                        { type: "condition", label: "Condition" },
                        { type: "interactive_buttons", label: "Buttons" },
                        { type: "interactive_list", label: "List" },
                        { type: "tag_contact", label: "Tag" },
                      ] as { type: WorkflowNodeType; label: string }[]
                    ).map((btn) => (
                      <button
                        key={btn.type}
                        type="button"
                        onClick={() => addNodeToCanvas(btn.type)}
                        className="px-2.5 py-1.5 rounded-md bg-[#F0F2F5] hover:bg-[#E9EDEF] text-xs font-medium text-[#111B21] flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#075E54]" />
                        <span>{btn.label}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleSaveWorkflow(true)}
                      disabled={saving}
                      className="ml-1 px-3 py-1.5 rounded-md bg-[#075E54] hover:bg-[#064e46] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? "Saving..." : "Save & Publish"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAutomation(selectedAutomation.id)}
                      className="p-1.5 rounded-md text-[#667781] hover:text-red-600 hover:bg-red-50"
                      title="Delete workflow"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Canvas + Node Inspector */}
                <div className="flex-1 flex min-h-0 overflow-hidden">
                  <div
                    ref={canvasRef}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={handleCanvasPointerUp}
                    onClick={() => setConnectSourceId(null)}
                    className="flex-1 workflow-canvas-grid relative overflow-auto min-h-[360px] select-none"
                  >
                    <div className="min-w-[1150px] min-h-[560px] relative">
                      {/* SVG Bezier Edge Connectors */}
                      <svg className="absolute inset-0 w-full h-full pointer-events-none">
                        <defs>
                          <marker
                            id="arrowHead"
                            markerWidth="8"
                            markerHeight="6"
                            refX="7"
                            refY="3"
                            orient="auto"
                          >
                            <polygon points="0 0, 8 3, 0 6" fill="#075E54" />
                          </marker>
                        </defs>
                        {edges.map((edge) => {
                          const src = nodes.find((n) => n.id === edge.source);
                          const tgt = nodes.find((n) => n.id === edge.target);
                          if (!src || !tgt) return null;
                          const x1 = src.x + 220;
                          const y1 = src.y + 44;
                          const x2 = tgt.x;
                          const y2 = tgt.y + 44;
                          const dx = Math.max(50, Math.abs(x2 - x1) * 0.5);
                          const path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                          const midX = (x1 + x2) / 2;
                          const midY = (y1 + y2) / 2;
                          return (
                            <g key={edge.id}>
                              <path
                                d={path}
                                stroke={edge.condition === "false" ? "#94A3B8" : "#075E54"}
                                strokeWidth="2"
                                fill="none"
                                markerEnd="url(#arrowHead)"
                              />
                              {edge.label && (
                                <g transform={`translate(${midX - 18}, ${midY - 10})`}>
                                  <rect
                                    width="36"
                                    height="18"
                                    rx="4"
                                    fill="#FFFFFF"
                                    stroke="#D1D7DB"
                                  />
                                  <text
                                    x="18"
                                    y="12"
                                    textAnchor="middle"
                                    fontSize="10"
                                    fontWeight="600"
                                    fill="#111B21"
                                  >
                                    {edge.label}
                                  </text>
                                </g>
                              )}
                            </g>
                          );
                        })}
                      </svg>

                      {/* Draggable Workflow Nodes */}
                      {nodes.map((node) => {
                        const meta = NODE_META[node.type] || NODE_META.message;
                        const Icon = meta.icon;
                        const isSelected = node.id === selectedNodeId;
                        const isConnecting = connectSourceId === node.id;

                        return (
                          <div
                            key={node.id}
                            onPointerDown={(e) => handleNodePointerDown(e, node)}
                            style={{ left: node.x, top: node.y, width: 220 }}
                            className={`absolute rounded-xl bg-white shadow-md border-2 cursor-grab active:cursor-grabbing transition-shadow ${
                              isSelected
                                ? "border-[#075E54] shadow-lg"
                                : isConnecting
                                ? "border-[#25D366] ring-2 ring-[#25D366]/30"
                                : "border-[#E9EDEF] hover:border-[#CBD5E1]"
                            }`}
                          >
                            <div
                              className="px-3 py-2 rounded-t-[10px] flex items-center justify-between gap-2"
                              style={{ backgroundColor: meta.bg }}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span style={{ color: meta.color }}>
                                  <Icon className="w-4 h-4 shrink-0" />
                                </span>
                                <span
                                  className="text-xs font-semibold truncate"
                                  style={{ color: meta.color }}
                                >
                                  {meta.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConnectSourceId(
                                      connectSourceId === node.id ? null : node.id
                                    );
                                    onNotify(
                                      "info",
                                      connectSourceId === node.id
                                        ? "Connection cancelled"
                                        : "Click a target node to connect"
                                    );
                                  }}
                                  title="Connect to another node"
                                  className="p-1 rounded hover:bg-black/10 text-[#54656F]"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                </button>
                                {node.type !== "trigger" && (
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeNode(node.id);
                                    }}
                                    title="Remove node"
                                    className="p-1 rounded hover:bg-red-100 text-[#54656F] hover:text-red-600"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="p-3 text-xs">
                              <div className="font-semibold text-[#111B21] truncate">
                                {node.label}
                              </div>
                              <div className="text-[#667781] mt-1 line-clamp-2 leading-relaxed">
                                {node.type === "trigger" &&
                                  `Keywords: ${node.data.keywords || "Any message"}`}
                                {node.type === "message" && (node.data.text || "Empty message")}
                                {node.type === "delay" &&
                                  `Wait ${node.data.duration || 5} ${node.data.unit || "minutes"}`}
                                {node.type === "condition" &&
                                  `If text contains "${node.data.contains || ""}"`}
                                {node.type === "interactive_buttons" &&
                                  `${(node.data.buttons || []).length} quick reply button(s)`}
                                {node.type === "interactive_list" &&
                                  `${node.data.button_label || "View Options"}`}
                                {node.type === "tag_contact" && `Add tag: ${node.data.tag || ""}`}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Node Inspector & Flow Simulator */}
                  <aside className="w-full lg:w-80 bg-white border-l border-[#E9EDEF] flex flex-col overflow-y-auto shrink-0">
                    <div className="p-4 border-b border-[#E9EDEF]">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667781] mb-3">
                        Node Configuration
                      </h3>

                      {selectedNode ? (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-[#54656F] mb-1">
                              Node Label
                            </label>
                            <input
                              type="text"
                              value={selectedNode.label}
                              onChange={(e) => updateSelectedNode({ label: e.target.value })}
                              className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                            />
                          </div>

                          {selectedNode.type === "trigger" && (
                            <>
                              <div>
                                <label className="block text-xs font-medium text-[#54656F] mb-1">
                                  Trigger Mode
                                </label>
                                <select
                                  value={selectedNode.data.trigger || "keyword"}
                                  onChange={(e) =>
                                    updateSelectedNode({}, { trigger: e.target.value })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                                >
                                  <option value="welcome">Welcome (New Contact / Greeting)</option>
                                  <option value="keyword">Keyword Match</option>
                                  <option value="all_messages">Every Incoming Message</option>
                                  <option value="away">Outside Business Hours</option>
                                  <option value="conditional">Conditional Flow</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-[#54656F] mb-1">
                                  Trigger Keywords (comma-separated)
                                </label>
                                <input
                                  type="text"
                                  value={selectedNode.data.keywords || ""}
                                  onChange={(e) =>
                                    updateSelectedNode({}, { keywords: e.target.value })
                                  }
                                  placeholder="hi, pricing, help"
                                  className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                                />
                              </div>
                            </>
                          )}

                          {selectedNode.type === "message" && (
                            <div>
                              <label className="block text-xs font-medium text-[#54656F] mb-1">
                                Message Body (supports {"{{name}}"})
                              </label>
                              <textarea
                                rows={4}
                                value={selectedNode.data.text || ""}
                                onChange={(e) => updateSelectedNode({}, { text: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                              />
                            </div>
                          )}

                          {selectedNode.type === "delay" && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-xs font-medium text-[#54656F] mb-1">
                                  Duration
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  value={selectedNode.data.duration || 5}
                                  onChange={(e) =>
                                    updateSelectedNode({}, { duration: Number(e.target.value) })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-[#54656F] mb-1">
                                  Unit
                                </label>
                                <select
                                  value={selectedNode.data.unit || "minutes"}
                                  onChange={(e) => updateSelectedNode({}, { unit: e.target.value })}
                                  className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm bg-white"
                                >
                                  <option value="seconds">Seconds</option>
                                  <option value="minutes">Minutes</option>
                                  <option value="hours">Hours</option>
                                  <option value="days">Days</option>
                                </select>
                              </div>
                            </div>
                          )}

                          {selectedNode.type === "condition" && (
                            <div>
                              <label className="block text-xs font-medium text-[#54656F] mb-1">
                                Incoming Message Contains
                              </label>
                              <input
                                type="text"
                                value={selectedNode.data.contains || ""}
                                onChange={(e) =>
                                  updateSelectedNode({}, { contains: e.target.value })
                                }
                                placeholder="e.g., enterprise"
                                className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                              />
                            </div>
                          )}

                          {(selectedNode.type === "interactive_buttons" ||
                            selectedNode.type === "interactive_list") && (
                            <>
                              <div>
                                <label className="block text-xs font-medium text-[#54656F] mb-1">
                                  Header Text
                                </label>
                                <input
                                  type="text"
                                  value={selectedNode.data.header || ""}
                                  onChange={(e) =>
                                    updateSelectedNode({}, { header: e.target.value })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-[#54656F] mb-1">
                                  Body Text
                                </label>
                                <textarea
                                  rows={3}
                                  value={selectedNode.data.body || ""}
                                  onChange={(e) =>
                                    updateSelectedNode({}, { body: e.target.value })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                                />
                              </div>
                              {selectedNode.type === "interactive_buttons" && (
                                <div>
                                  <label className="block text-xs font-medium text-[#54656F] mb-1">
                                    Button Labels (comma-separated, max 3)
                                  </label>
                                  <input
                                    type="text"
                                    value={(selectedNode.data.buttons || [])
                                      .map((b: any) => b.title)
                                      .join(", ")}
                                    onChange={(e) => {
                                      const btns = e.target.value
                                        .split(",")
                                        .map((s) => s.trim())
                                        .filter(Boolean)
                                        .slice(0, 3)
                                        .map((title, idx) => ({ id: `btn_${idx}`, title }));
                                      updateSelectedNode({}, { buttons: btns });
                                    }}
                                    className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                                  />
                                </div>
                              )}
                            </>
                          )}

                          {selectedNode.type === "tag_contact" && (
                            <div>
                              <label className="block text-xs font-medium text-[#54656F] mb-1">
                                CRM Tag Name
                              </label>
                              <input
                                type="text"
                                value={selectedNode.data.tag || ""}
                                onChange={(e) => updateSelectedNode({}, { tag: e.target.value })}
                                className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-sm"
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-[#667781]">
                          Select any node on the canvas to configure its properties.
                        </p>
                      )}
                    </div>

                    {/* Workflow Test Simulator */}
                    <div className="p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#667781]">
                        <Bot className="w-4 h-4 text-[#075E54]" />
                        <span>Flow Simulator</span>
                      </div>
                      <input
                        type="text"
                        value={testInput}
                        onChange={(e) => setTestInput(e.target.value)}
                        placeholder="Sample customer message..."
                        className="w-full px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-xs"
                      />
                      <button
                        type="button"
                        onClick={runTestSimulation}
                        className="w-full py-2 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Run Test Execution</span>
                      </button>

                      {testResults && (
                        <div className="space-y-2 pt-2">
                          {testResults.map((step, i) => (
                            <div
                              key={i}
                              className="p-2.5 rounded-lg bg-[#F0F2F5] border border-[#E9EDEF] text-xs"
                            >
                              <div className="font-semibold text-[#075E54]">{step.node}</div>
                              <div className="text-[#111B21] mt-0.5">{step.output}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </aside>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-sm text-[#667781]">
                Select or create an automation workflow to begin editing.
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE NEW AUTOMATION MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">Create Automation Workflow</h3>
              <button type="button" onClick={() => setCreateModalOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-1">
                  Workflow Name
                </label>
                <input
                  type="text"
                  value={newAutoName}
                  onChange={(e) => setNewAutoName(e.target.value)}
                  placeholder="e.g., VIP Onboarding Welcome"
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#54656F] mb-2">
                  Choose Automation Blueprint
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                  {WORKFLOW_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setNewAutoPreset(p.id)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        newAutoPreset === p.id
                          ? "border-[#075E54] bg-[#E7FCE3]/50"
                          : "border-[#E9EDEF] hover:bg-[#F0F2F5]"
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#111B21]">{p.name}</div>
                      <div className="text-[11px] text-[#667781] mt-0.5 line-clamp-2">
                        {p.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-[#F0F2F5] border-t border-[#E9EDEF] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 rounded-lg text-sm text-[#54656F]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateAutomation}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#075E54] text-white hover:bg-[#064e46]"
              >
                Create Workflow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
