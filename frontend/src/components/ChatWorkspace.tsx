"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Film,
  Forward,
  Image as ImageIcon,
  List,
  Mic,
  MicOff,
  MoreVertical,
  Paperclip,
  Pause,
  Phone,
  PhoneOff,
  Pin,
  Play,
  Plus,
  Reply,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from "lucide-react";
import {
  API_BASE,
  apiRequest,
  formatDateSeparator,
  formatLastSeen,
  formatListTimestamp,
  formatTime,
} from "@/lib/api";
import { Contact, Conversation, Message, Template } from "@/types";
import { Avatar, MessageStatusTick } from "./WhatsAppIcons";

interface ChatWorkspaceProps {
  conversations: Conversation[];
  activeConversationId: number | null;
  onSelectConversation: (id: number | null) => void;
  onConversationsRefresh: () => void;
  contacts: Contact[];
  templates: Template[];
  defaultFilter?: "all" | "unread" | "favorites" | "groups" | "archived";
  socket: any;
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}

export function ChatWorkspace({
  conversations,
  activeConversationId,
  onSelectConversation,
  onConversationsRefresh,
  contacts,
  templates,
  defaultFilter = "all",
  socket,
  onNotify,
}: ChatWorkspaceProps) {
  const [filter, setFilter] = useState<"all" | "unread" | "favorites" | "groups" | "archived">(defaultFilter);
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [forwardTargets, setForwardTargets] = useState<number[]>([]);

  // In-chat search
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [chatSearchIdx, setChatSearchIdx] = useState(0);

  // Header menu & info drawer
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);

  // Simulate customer message modal (for testing live automations)
  const [simModalOpen, setSimModalOpen] = useState(false);
  const [simText, setSimText] = useState("Hi, I need pricing details");

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Audio playback state
  const [playingMsgId, setPlayingMsgId] = useState<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  // Call modal state
  const [activeCall, setActiveCall] = useState<{
    mode: "voice" | "video";
    name: string;
    color: string;
    seconds: number;
    muted: boolean;
    videoOff: boolean;
  } | null>(null);

  // New Chat / Group modal
  const [newChatModalOpen, setNewChatModalOpen] = useState(false);
  const [newChatMode, setNewChatMode] = useState<"direct" | "group">("direct");
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupMembers, setNewGroupMembers] = useState<number[]>([]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFilter(defaultFilter);
  }, [defaultFilter]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  // Filter chat list
  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (filter === "archived") {
        if (!c.is_archived) return false;
      } else {
        if (c.is_archived && filter === "all") return false;
      }
      if (filter === "unread" && c.unread_count <= 0) return false;
      if (filter === "favorites" && !c.is_favorite) return false;
      if (filter === "groups" && !c.is_group) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${c.display_name} ${c.phone} ${c.last_message_preview}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [conversations, filter, searchQuery]);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMessages(true);
    apiRequest<{ messages: Message[]; conversation: Conversation }>(
      `/api/conversations/${activeConversationId}/messages`
    )
      .then((res) => {
        if (!cancelled) {
          setMessages(res.messages);
          onConversationsRefresh();
        }
      })
      .catch((err) => {
        if (!cancelled) onNotify("error", err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeConversationId]);

  // Listen to real-time Socket.IO events
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: Message) => {
      if (msg.conversation_id === activeConversationId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
      }
    };

    const handleStatus = (payload: {
      id: number;
      conversation_id: number;
      status: Message["status"];
      error_message?: string;
    }) => {
      if (payload.conversation_id === activeConversationId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === payload.id
              ? {
                  ...m,
                  status: payload.status,
                  error_message: payload.error_message ?? m.error_message,
                }
              : m
          )
        );
      }
    };

    socket.on("message:new", handleNewMessage);
    socket.on("message:status", handleStatus);
    return () => {
      socket.off("message:new", handleNewMessage);
      socket.off("message:status", handleStatus);
    };
  }, [socket, activeConversationId]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (!chatSearchOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, activeConversationId]);

  // Call timer
  useEffect(() => {
    if (!activeCall) return;
    const t = setInterval(() => {
      setActiveCall((prev) => (prev ? { ...prev, seconds: prev.seconds + 1 } : null));
    }, 1000);
    return () => clearInterval(t);
  }, [activeCall?.mode]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  // In-chat search matches
  const matchedMessageIds = useMemo(() => {
    if (!chatSearchQuery.trim()) return [];
    const q = chatSearchQuery.toLowerCase();
    return messages
      .filter((m) => m.content.toLowerCase().includes(q) || m.media_name.toLowerCase().includes(q))
      .map((m) => m.id);
  }, [messages, chatSearchQuery]);

  const scrollToMessage = (id: number) => {
    const el = document.getElementById(`msg-${id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleSendText = async (overrideContent?: string, extra?: Partial<Message>) => {
    const text = (overrideContent ?? draft).trim();
    if (!text && !extra?.media_url) return;
    if (!activeConversationId || sending) return;

    setSending(true);
    try {
      const res = await apiRequest<{
        message: Message;
        meta_result?: { mode?: string; status?: string; error?: string };
      }>(
        `/api/conversations/${activeConversationId}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            sender_type: "agent",
            content: text,
            msg_type: extra?.msg_type || "text",
            media_url: extra?.media_url || "",
            media_name: extra?.media_name || "",
            media_size: extra?.media_size || "",
            audio_duration: extra?.audio_duration || "",
            reply_to_id: replyTo?.id || null,
          }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      if (!overrideContent) setDraft("");
      setReplyTo(null);
      onConversationsRefresh();
      if (res.meta_result?.mode === "live" && res.meta_result?.status === "failed") {
        onNotify("error", res.meta_result.error || "Meta Cloud API delivery failed");
      }
    } catch (err: any) {
      const msg = err.message || "Failed to send message";
      onNotify("error", msg);
      if (msg.toLowerCase().includes("24-hour customer service window")) {
        setTemplatePickerOpen(true);
      }
    } finally {
      setSending(false);
    }
  };

  const handleSimulateIncoming = async (customText?: string) => {
    if (!activeConversationId) return;
    const textToSend = (customText ?? simText).trim();
    if (!textToSend) return;
    try {
      const res = await apiRequest<{ message: Message; automated_responses: Message[] }>(
        `/api/conversations/${activeConversationId}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            sender_type: "contact",
            content: textToSend,
            msg_type: "text",
          }),
        }
      );
      setMessages((prev) => {
        const next = [...prev];
        if (!next.some((m) => m.id === res.message.id)) next.push(res.message);
        for (const am of res.automated_responses || []) {
          if (!next.some((m) => m.id === am.id)) next.push(am);
        }
        return next;
      });
      setSimModalOpen(false);
      onConversationsRefresh();
      if (res.automated_responses?.length) {
        onNotify("success", `Automation triggered ${res.automated_responses.length} reply message(s)`);
      } else {
        onNotify("info", "Incoming customer message simulated");
      }
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleFileUpload = async (file: File, expectedKind?: "image" | "video" | "document") => {
    if (!activeConversationId) return;
    const formData = new FormData();
    formData.append("file", file);
    if (expectedKind) formData.append("kind", expectedKind);
    try {
      const uploaded = await apiRequest<{
        url: string;
        name: string;
        size: string;
        kind: "image" | "video" | "document" | "audio";
      }>("/api/upload", {
        method: "POST",
        body: formData,
      });
      const msgType = expectedKind || (uploaded.kind === "image" ? "image" : uploaded.kind === "video" ? "video" : "document");
      await handleSendText(uploaded.name, {
        msg_type: msgType,
        media_url: uploaded.url,
        media_name: uploaded.name,
        media_size: uploaded.size,
      });
      setAttachMenuOpen(false);
      onNotify("success", `Attachment "${uploaded.name}" sent`);
    } catch (err: any) {
      onNotify("error", err.message || "File upload failed");
    }
  };

  // Voice recording handlers
  const startRecording = async () => {
    setIsRecording(true);
    setRecordingSeconds(0);
    audioChunksRef.current = [];
    recordTimerRef.current = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        recorder.start();
      }
    } catch {
      // Fallback gracefully when microphone permission is unavailable in headless/sandbox environments
    }
  };

  const stopRecording = async (shouldSend: boolean) => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    const durLabel = formatTimer(Math.max(1, recordingSeconds));
    const recorder = mediaRecorderRef.current;

    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
        recorder.stream.getTracks().forEach((t) => t.stop());
      });
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);

    if (!shouldSend || !activeConversationId) return;

    if (audioChunksRef.current.length > 0) {
      const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
      const file = new File([blob], `voice-note-${Date.now()}.webm`, { type: "audio/webm" });
      const formData = new FormData();
      formData.append("file", file);
      try {
        const uploaded = await apiRequest<{ url: string; name: string; size: string }>("/api/upload", {
          method: "POST",
          body: formData,
        });
        await handleSendText("Voice message", {
          msg_type: "audio",
          media_url: uploaded.url,
          media_name: uploaded.name,
          audio_duration: durLabel,
        });
        return;
      } catch {
        // Fallback to metadata-only voice note if upload fails
      }
    }

    await handleSendText("Voice message", {
      msg_type: "audio",
      audio_duration: durLabel,
    });
  };

  const togglePlayAudio = (msg: Message) => {
    if (playingMsgId === msg.id) {
      audioElRef.current?.pause();
      setPlayingMsgId(null);
      return;
    }
    if (msg.media_url) {
      const audio = new Audio(`${API_BASE}${msg.media_url}`);
      audioElRef.current = audio;
      audio.onended = () => setPlayingMsgId(null);
      audio.play().catch(() => {
        setPlayingMsgId(msg.id);
        setTimeout(() => setPlayingMsgId(null), 2500);
      });
    } else {
      setTimeout(() => setPlayingMsgId((curr) => (curr === msg.id ? null : curr)), 2500);
    }
    setPlayingMsgId(msg.id);
  };

  const togglePinOrFavorite = async (
    conv: Conversation,
    field: "is_pinned" | "is_favorite" | "is_archived",
    e?: React.MouseEvent
  ) => {
    e?.stopPropagation();
    try {
      await apiRequest(`/api/conversations/${conv.id}`, {
        method: "PATCH",
        body: JSON.stringify({ [field]: !conv[field] }),
      });
      if (field === "is_archived") {
        onNotify("info", !conv.is_archived ? "Conversation archived" : "Conversation unarchived");
      }
      onConversationsRefresh();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleForwardSubmit = async () => {
    if (!forwardMsg || !forwardTargets.length) return;
    try {
      await apiRequest("/api/messages/forward", {
        method: "POST",
        body: JSON.stringify({
          message_id: forwardMsg.id,
          target_conversation_ids: forwardTargets,
        }),
      });
      onNotify("success", `Message forwarded to ${forwardTargets.length} conversation(s)`);
      setForwardMsg(null);
      setForwardTargets([]);
      onConversationsRefresh();
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleCreateChat = async (contactId?: number) => {
    try {
      if (newChatMode === "direct" && contactId) {
        const res = await apiRequest<{ conversation: Conversation }>("/api/conversations", {
          method: "POST",
          body: JSON.stringify({ is_group: false, contact_id: contactId }),
        });
        onConversationsRefresh();
        onSelectConversation(res.conversation.id);
        setNewChatModalOpen(false);
      } else if (newChatMode === "group") {
        if (!newGroupName.trim()) {
          onNotify("error", "Enter a group name");
          return;
        }
        const res = await apiRequest<{ conversation: Conversation }>("/api/conversations", {
          method: "POST",
          body: JSON.stringify({
            is_group: true,
            group_name: newGroupName.trim(),
            group_members: newGroupMembers,
          }),
        });
        onConversationsRefresh();
        onSelectConversation(res.conversation.id);
        setNewChatModalOpen(false);
        setNewGroupName("");
        setNewGroupMembers([]);
        onNotify("success", "Group conversation created");
      }
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const insertTemplateIntoComposer = (tpl: Template) => {
    let text = tpl.body_text;
    (tpl.sample_values || []).forEach((val, idx) => {
      text = text.replace(`{{${idx + 1}}}`, val);
    });
    setDraft(text);
    setTemplatePickerOpen(false);
    setAttachMenuOpen(false);
  };

  const handleSendTemplate = async (tpl: Template) => {
    if (!activeConversationId || sending) return;
    let text = tpl.body_text;
    const params: string[] = [];
    (tpl.sample_values || []).forEach((val, idx) => {
      const placeholder = `{{${idx + 1}}}`;
      if (text.includes(placeholder)) {
        params.push(val);
      }
      text = text.replace(placeholder, val);
    });

    setSending(true);
    try {
      const res = await apiRequest<{
        message: Message;
        meta_result?: { mode?: string; status?: string; error?: string };
      }>(`/api/conversations/${activeConversationId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          sender_type: "agent",
          content: text,
          msg_type: "template",
          template_name: tpl.name,
          template_language: tpl.language || "en_US",
          template_params: params.length > 0 ? params : undefined,
        }),
      });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setTemplatePickerOpen(false);
      setAttachMenuOpen(false);
      onConversationsRefresh();
      if (res.meta_result?.mode === "live" && res.meta_result?.status === "failed") {
        onNotify("error", res.meta_result.error || "Meta template delivery failed");
      } else {
        onNotify("success", `Template '${tpl.name}' sent`);
      }
    } catch (err: any) {
      onNotify("error", err.message || "Failed to send template");
    } finally {
      setSending(false);
    }
  };

  // Group messages with date separators
  const messagesWithSeparators = useMemo(() => {
    const items: ({ type: "date"; label: string; key: string } | { type: "msg"; msg: Message })[] = [];
    let lastDate = "";
    for (const m of messages) {
      const label = formatDateSeparator(m.created_at);
      if (label && label !== lastDate) {
        items.push({ type: "date", label, key: `date-${m.id}-${label}` });
        lastDate = label;
      }
      items.push({ type: "msg", msg: m });
    }
    return items;
  }, [messages]);

  return (
    <div className="flex flex-1 h-full min-w-0 bg-white overflow-hidden">
      {/* MIDDLE COLUMN: CHAT LIST */}
      <section
        className={`${
          activeConversationId ? "hidden md:flex" : "flex"
        } w-full md:w-[360px] lg:w-[390px] flex-col border-r border-[#E9EDEF] bg-white shrink-0 h-full`}
      >
        {/* Chat List Header */}
        <div className="h-[60px] px-4 flex items-center justify-between bg-[#F0F2F5] border-b border-[#E9EDEF] shrink-0">
          <h1 className="text-lg font-semibold text-[#111B21]">
            {filter === "groups"
              ? "Communities & Groups"
              : filter === "archived"
              ? "Archived Chats"
              : "Chats"}
          </h1>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setNewChatMode(filter === "groups" ? "group" : "direct");
                setNewChatModalOpen(true);
              }}
              className="p-2 rounded-full text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21] transition-colors"
              title="New chat or group"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search Conversations */}
        <div className="px-3 py-2 border-b border-[#E9EDEF] bg-white shrink-0">
          <div className="relative flex items-center bg-[#F0F2F5] rounded-lg px-3 py-1.5">
            <Search className="w-4 h-4 text-[#667781] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search or start new chat"
              className="w-full bg-transparent pl-3 pr-6 text-sm text-[#111B21] placeholder:text-[#667781] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-[#667781] hover:text-[#111B21]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 mt-2 overflow-x-auto">
            {(
              [
                { id: "all", label: "All" },
                { id: "unread", label: "Unread" },
                { id: "favorites", label: "Favorites" },
                { id: "groups", label: "Groups" },
                { id: "archived", label: "Archived" },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                  filter === pill.id
                    ? "bg-[#E7FCE3] text-[#075E54] border border-[#25D366]/40"
                    : "bg-[#F0F2F5] text-[#54656F] hover:bg-[#E9EDEF]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation Items */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#F0F2F5]">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#667781]">
              No conversations match the current filter.
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const selected = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  onClick={() => onSelectConversation(conv.id)}
                  className={`group flex items-center gap-3 px-3.5 py-3 cursor-pointer transition-colors ${
                    selected ? "bg-[#F0F2F5]" : "hover:bg-[#F5F6F6]"
                  }`}
                >
                  <Avatar
                    name={conv.display_name}
                    color={conv.avatar_color}
                    isOnline={conv.is_online}
                    isGroup={conv.is_group}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[15px] font-medium text-[#111B21] truncate">
                          {conv.display_name}
                        </span>
                        {conv.is_favorite && (
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                        )}
                      </div>
                      <span
                        className={`text-[11px] shrink-0 ${
                          conv.unread_count > 0
                            ? "text-[#25D366] font-semibold"
                            : "text-[#667781]"
                        }`}
                      >
                        {formatListTimestamp(conv.last_message_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <div className="flex items-center gap-1 min-w-0 text-[13px] text-[#667781]">
                        {conv.last_message_sender === "agent" && (
                          <MessageStatusTick status={conv.last_message_status} />
                        )}
                        <span className="truncate">{conv.last_message_preview}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {conv.is_pinned && (
                          <Pin className="w-3.5 h-3.5 text-[#667781] rotate-45" />
                        )}
                        {conv.unread_count > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#25D366] text-white text-[11px] font-semibold flex items-center justify-center">
                            {conv.unread_count}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => togglePinOrFavorite(conv, "is_pinned", e)}
                          title={conv.is_pinned ? "Unpin chat" : "Pin chat"}
                          className="hidden group-hover:inline-flex p-0.5 rounded text-[#667781] hover:text-[#111B21]"
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* RIGHT COLUMN: CHAT WINDOW */}
      <section
        className={`${
          activeConversationId ? "flex" : "hidden md:flex"
        } flex-1 flex-col h-full min-w-0 relative bg-[#EFEAE2]`}
      >
        {!activeConversation ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#F0F2F5] border-b-[6px] border-[#25D366]">
            <div className="w-16 h-16 rounded-full bg-[#075E54]/10 flex items-center justify-center mb-4">
              <Users className="w-8 h-8 text-[#075E54]" />
            </div>
            <h2 className="text-2xl font-light text-[#41525D] mb-2">
              WhatsApp Business Automation
            </h2>
            <p className="text-sm text-[#667781] max-w-md leading-relaxed">
              Select a conversation from the left panel to message customers in real time, send approved templates, share documents, or inspect automated workflow replies.
            </p>
          </div>
        ) : (
          <>
            {/* Chat Window Header */}
            <header className="h-[60px] px-4 bg-[#F0F2F5] border-b border-[#E9EDEF] flex items-center justify-between shrink-0 z-20">
              <div
                className="flex items-center gap-3 min-w-0 cursor-pointer"
                onClick={() => setInfoDrawerOpen((o) => !o)}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectConversation(null);
                  }}
                  className="md:hidden p-1.5 -ml-1.5 rounded-full text-[#54656F] hover:bg-[#E9EDEF]"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar
                  name={activeConversation.display_name}
                  color={activeConversation.avatar_color}
                  isOnline={activeConversation.is_online}
                  isGroup={activeConversation.is_group}
                />
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[#111B21] truncate flex items-center gap-2">
                    <span>{activeConversation.display_name}</span>
                    {activeConversation.contact?.segment && (
                      <span className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded bg-[#075E54]/10 text-[#075E54]">
                        {activeConversation.contact.segment}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#667781] truncate">
                    {activeConversation.is_group
                      ? `${activeConversation.group_members.length} participants`
                      : activeConversation.is_online
                      ? "online"
                      : formatLastSeen(activeConversation.last_seen)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 relative">
                <button
                  type="button"
                  onClick={() =>
                    setActiveCall({
                      mode: "video",
                      name: activeConversation.display_name,
                      color: activeConversation.avatar_color,
                      seconds: 0,
                      muted: false,
                      videoOff: false,
                    })
                  }
                  className="p-2 rounded-full text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21] transition-colors"
                  title="Video call"
                >
                  <Video className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveCall({
                      mode: "voice",
                      name: activeConversation.display_name,
                      color: activeConversation.avatar_color,
                      seconds: 0,
                      muted: false,
                      videoOff: true,
                    })
                  }
                  className="p-2 rounded-full text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21] transition-colors"
                  title="Voice call"
                >
                  <Phone className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChatSearchOpen((prev) => !prev);
                    setChatSearchQuery("");
                  }}
                  className={`p-2 rounded-full transition-colors ${
                    chatSearchOpen
                      ? "bg-[#E9EDEF] text-[#075E54]"
                      : "text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21]"
                  }`}
                  title="Search conversation"
                >
                  <Search className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => setHeaderMenuOpen((prev) => !prev)}
                  className="p-2 rounded-full text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21] transition-colors"
                  title="Conversation options"
                >
                  <MoreVertical className="w-[18px] h-[18px]" />
                </button>

                {headerMenuOpen && (
                  <div className="absolute right-0 top-11 w-56 bg-white rounded-lg shadow-lg border border-[#E9EDEF] py-1.5 z-30 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setInfoDrawerOpen((o) => !o);
                        setHeaderMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-2.5"
                    >
                      <Users className="w-4 h-4 text-[#667781]" />
                      <span>Contact details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        togglePinOrFavorite(activeConversation, "is_pinned");
                        setHeaderMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-2.5"
                    >
                      <Pin className="w-4 h-4 text-[#667781]" />
                      <span>{activeConversation.is_pinned ? "Unpin conversation" : "Pin conversation"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        togglePinOrFavorite(activeConversation, "is_favorite");
                        setHeaderMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-2.5"
                    >
                      <Star className="w-4 h-4 text-[#667781]" />
                      <span>{activeConversation.is_favorite ? "Remove from favorites" : "Add to favorites"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        togglePinOrFavorite(activeConversation, "is_archived");
                        setHeaderMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-2.5"
                    >
                      <Archive className="w-4 h-4 text-[#667781]" />
                      <span>{activeConversation.is_archived ? "Unarchive chat" : "Archive chat"}</span>
                    </button>
                    <div className="my-1 border-t border-[#E9EDEF]" />
                    <button
                      type="button"
                      onClick={() => {
                        setSimModalOpen(true);
                        setHeaderMenuOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-[#075E54] font-medium hover:bg-[#F0F2F5] flex items-center gap-2.5"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Simulate customer reply</span>
                    </button>
                  </div>
                )}
              </div>
            </header>

            {/* In-chat Search Bar */}
            {chatSearchOpen && (
              <div className="px-4 py-2 bg-white border-b border-[#E9EDEF] flex items-center gap-2 z-10">
                <Search className="w-4 h-4 text-[#667781]" />
                <input
                  type="text"
                  autoFocus
                  value={chatSearchQuery}
                  onChange={(e) => {
                    setChatSearchQuery(e.target.value);
                    setChatSearchIdx(0);
                  }}
                  placeholder="Search messages in this chat..."
                  className="flex-1 text-sm text-[#111B21] focus:outline-none"
                />
                {matchedMessageIds.length > 0 && (
                  <div className="flex items-center gap-1 text-xs text-[#667781]">
                    <span>
                      {chatSearchIdx + 1} of {matchedMessageIds.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = (chatSearchIdx - 1 + matchedMessageIds.length) % matchedMessageIds.length;
                        setChatSearchIdx(next);
                        scrollToMessage(matchedMessageIds[next]);
                      }}
                      className="p-1 hover:bg-[#F0F2F5] rounded"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = (chatSearchIdx + 1) % matchedMessageIds.length;
                        setChatSearchIdx(next);
                        scrollToMessage(matchedMessageIds[next]);
                      }}
                      className="p-1 hover:bg-[#F0F2F5] rounded"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setChatSearchOpen(false);
                    setChatSearchQuery("");
                  }}
                  className="p-1 text-[#667781] hover:text-[#111B21]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Main Chat Messages Area + Optional Contact Drawer */}
            <div className="flex-1 flex min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto wa-chat-wallpaper px-4 sm:px-8 lg:px-14 py-4 space-y-2">
                {loadingMessages ? (
                  <div className="flex items-center justify-center h-full">
                    <div className="px-4 py-2 rounded-lg bg-white/90 shadow-sm text-sm text-[#667781]">
                      Loading conversation history...
                    </div>
                  </div>
                ) : (
                  messagesWithSeparators.map((entry) => {
                    if (entry.type === "date") {
                      return (
                        <div key={entry.key} className="flex justify-center my-3">
                          <span className="px-3 py-1 rounded-lg bg-white/95 shadow-sm text-[11.5px] font-medium text-[#54656F] uppercase tracking-wide">
                            {entry.label}
                          </span>
                        </div>
                      );
                    }

                    const m = entry.msg;
                    if (m.sender_type === "system") {
                      return (
                        <div key={m.id} className="flex justify-center my-2">
                          <span className="px-3 py-1 rounded-lg bg-[#FFF8C5]/95 shadow-sm text-xs text-[#54656F]">
                            {m.content}
                          </span>
                        </div>
                      );
                    }

                    const isOutgoing = m.sender_type === "agent" || m.sender_type === "automation";
                    const isHighlighted =
                      chatSearchQuery.trim() &&
                      m.content.toLowerCase().includes(chatSearchQuery.toLowerCase());

                    return (
                      <div
                        id={`msg-${m.id}`}
                        key={m.id}
                        className={`flex ${isOutgoing ? "justify-end" : "justify-start"} group`}
                      >
                        <div
                          className={`relative max-w-[82%] sm:max-w-[68%] rounded-lg px-3 py-1.5 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] text-[14.2px] leading-[19px] text-[#111B21] ${
                            isOutgoing
                              ? "bg-[#DCF8C6] rounded-tr-none"
                              : "bg-[#F0F2F5] rounded-tl-none border border-[#E2E6EA]"
                          } ${isHighlighted ? "ring-2 ring-[#25D366]" : ""}`}
                        >
                          {/* Hover Reply / Forward / Copy Controls */}
                          <div
                            className={`hidden group-hover:flex items-center gap-0.5 absolute top-1 ${
                              isOutgoing ? "-left-20" : "-right-20"
                            } bg-white/95 border border-[#E9EDEF] rounded-md shadow-sm px-1 py-0.5 z-10`}
                          >
                            <button
                              type="button"
                              onClick={() => setReplyTo(m)}
                              title="Reply"
                              className="p-1 text-[#54656F] hover:text-[#075E54] rounded"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setForwardMsg(m);
                                setForwardTargets([]);
                              }}
                              title="Forward"
                              className="p-1 text-[#54656F] hover:text-[#075E54] rounded"
                            >
                              <Forward className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(m.content);
                                onNotify("info", "Message copied to clipboard");
                              }}
                              title="Copy"
                              className="p-1 text-[#54656F] hover:text-[#075E54] rounded"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Sender badge for Groups or Automated messages */}
                          {(activeConversation.is_group && !isOutgoing) || m.sender_type === "automation" ? (
                            <div className="flex items-center justify-between gap-3 mb-0.5">
                              <span
                                className={`text-[11.5px] font-semibold ${
                                  m.sender_type === "automation" ? "text-[#075E54]" : "text-[#128C7E]"
                                }`}
                              >
                                {m.sender_name || "Customer"}
                              </span>
                              {m.sender_type === "automation" && (
                                <span className="px-1.5 py-0.5 rounded bg-[#075E54]/10 text-[#075E54] text-[10px] font-medium">
                                  Automated
                                </span>
                              )}
                            </div>
                          ) : null}

                          {m.forwarded_from && (
                            <div className="flex items-center gap-1 text-[11px] italic text-[#667781] mb-0.5">
                              <Forward className="w-3 h-3" />
                              <span>Forwarded</span>
                            </div>
                          )}

                          {/* Reply Quote Block */}
                          {m.reply_preview && (
                            <div className="mb-1.5 px-2.5 py-1.5 rounded bg-black/5 border-l-4 border-[#075E54] text-xs">
                              <div className="font-semibold text-[#075E54] truncate">
                                {m.reply_preview.sender}
                              </div>
                              <div className="text-[#54656F] truncate">
                                {m.reply_preview.content}
                              </div>
                            </div>
                          )}

                          {/* Message Body by Type */}
                          {m.msg_type === "image" && m.media_url && (
                            <div className="mb-1.5">
                              <img
                                src={`${API_BASE}${m.media_url}`}
                                alt={m.media_name || "Attachment"}
                                className="max-h-60 rounded-md object-cover border border-black/10"
                              />
                            </div>
                          )}

                          {m.msg_type === "video" && m.media_url && (
                            <div className="mb-1.5">
                              <video
                                controls
                                src={`${API_BASE}${m.media_url}`}
                                className="max-h-60 w-full rounded-md border border-black/10 bg-black"
                              />
                            </div>
                          )}

                          {m.msg_type === "document" && (
                            <div className="mb-1.5 flex items-center gap-3 p-2.5 rounded-md bg-black/5 border border-black/5">
                              <div className="w-9 h-9 rounded bg-[#075E54]/15 text-[#075E54] flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-[#111B21] truncate">
                                  {m.media_name || m.content}
                                </div>
                                <div className="text-[11px] text-[#667781]">
                                  {m.media_size || "Document"}
                                </div>
                              </div>
                              {m.media_url && (
                                <a
                                  href={`${API_BASE}${m.media_url}`}
                                  download={m.media_name}
                                  className="p-1.5 rounded-full hover:bg-black/10 text-[#54656F]"
                                  title="Download file"
                                >
                                  <Download className="w-4 h-4" />
                                </a>
                              )}
                            </div>
                          )}

                          {m.msg_type === "audio" && (
                            <div className="flex items-center gap-2.5 py-1 min-w-[210px]">
                              <button
                                type="button"
                                onClick={() => togglePlayAudio(m)}
                                className="w-8 h-8 rounded-full bg-[#075E54] text-white flex items-center justify-center shrink-0"
                              >
                                {playingMsgId === m.id ? (
                                  <Pause className="w-4 h-4" />
                                ) : (
                                  <Play className="w-4 h-4 ml-0.5" />
                                )}
                              </button>
                              <div className="flex-1">
                                <div className="flex items-center gap-0.5 h-5">
                                  {[4, 8, 12, 7, 14, 10, 6, 13, 9, 11, 5, 10, 8, 12, 6, 9].map(
                                    (h, i) => (
                                      <span
                                        key={i}
                                        className={`w-1 rounded-full transition-colors ${
                                          playingMsgId === m.id
                                            ? "bg-[#25D366]"
                                            : "bg-[#8696A0]"
                                        }`}
                                        style={{ height: `${h}px` }}
                                      />
                                    )
                                  )}
                                </div>
                                <div className="text-[10.5px] text-[#667781]">
                                  {m.audio_duration || "0:12"}
                                </div>
                              </div>
                            </div>
                          )}

                          {m.msg_type === "interactive" && m.interactive_data ? (
                            <div className="space-y-1.5">
                              {m.interactive_data.header && (
                                <div className="text-xs font-semibold text-[#111B21]">
                                  {m.interactive_data.header}
                                </div>
                              )}
                              <div className="whitespace-pre-wrap">{m.interactive_data.body}</div>
                              {m.interactive_data.footer && (
                                <div className="text-[11px] text-[#667781]">
                                  {m.interactive_data.footer}
                                </div>
                              )}
                              {m.interactive_data.buttons && m.interactive_data.buttons.length > 0 && (
                                <div className="pt-1.5 border-t border-black/10 flex flex-col gap-1">
                                  {m.interactive_data.buttons.map((b) => (
                                    <button
                                      key={b.id}
                                      type="button"
                                      onClick={() => handleSimulateIncoming(b.title)}
                                      className="w-full py-1.5 px-2 rounded bg-white/80 hover:bg-white text-[#027EB5] text-xs font-medium text-center border border-black/5 transition-colors"
                                    >
                                      {b.title}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {m.interactive_data.sections && m.interactive_data.sections.length > 0 && (
                                <div className="pt-1.5 border-t border-black/10 space-y-1">
                                  {m.interactive_data.sections.map((sec, sIdx) => (
                                    <div key={sIdx} className="space-y-1">
                                      <div className="text-[11px] font-semibold text-[#667781] uppercase">
                                        {sec.title}
                                      </div>
                                      {sec.rows.map((r) => (
                                        <button
                                          key={r.id}
                                          type="button"
                                          onClick={() => handleSimulateIncoming(r.title)}
                                          className="w-full px-2.5 py-1.5 rounded bg-white/80 hover:bg-white text-left border border-black/5"
                                        >
                                          <div className="text-xs font-medium text-[#027EB5] flex items-center gap-1.5">
                                            <List className="w-3.5 h-3.5" />
                                            <span>{r.title}</span>
                                          </div>
                                          {r.description && (
                                            <div className="text-[11px] text-[#667781]">
                                              {r.description}
                                            </div>
                                          )}
                                        </button>
                                      ))}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            m.msg_type !== "document" &&
                            m.msg_type !== "audio" && (
                              <div className="whitespace-pre-wrap break-words pr-12">
                                {m.content}
                              </div>
                            )
                          )}

                          {/* Failure Reason (if Meta rejected / webhook failed) */}
                          {m.status === "failed" && m.error_message && (
                            <div className="mt-1.5 px-2 py-1 rounded bg-red-50 border border-red-200 text-[11px] text-red-700 leading-snug">
                              {m.error_message}
                            </div>
                          )}

                          {/* Timestamp + Ticks */}
                          <div className="flex items-center justify-end gap-1 mt-0.5 -mb-0.5 text-[10.5px] text-[#667781]">
                            <span>{formatTime(m.created_at)}</span>
                            {isOutgoing && <MessageStatusTick status={m.status} />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Contact / Group Details Drawer */}
              {infoDrawerOpen && (
                <aside className="hidden lg:flex w-80 bg-white border-l border-[#E9EDEF] flex-col overflow-y-auto shrink-0">
                  <div className="h-[60px] px-4 flex items-center justify-between border-b border-[#E9EDEF] bg-[#F0F2F5]">
                    <span className="text-sm font-semibold text-[#111B21]">
                      {activeConversation.is_group ? "Group Info" : "Contact Info"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setInfoDrawerOpen(false)}
                      className="p-1 text-[#54656F] hover:text-[#111B21]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-5 flex flex-col items-center text-center border-b border-[#E9EDEF]">
                    <Avatar
                      name={activeConversation.display_name}
                      color={activeConversation.avatar_color}
                      size="lg"
                      isOnline={activeConversation.is_online}
                      isGroup={activeConversation.is_group}
                    />
                    <h3 className="mt-3 text-base font-semibold text-[#111B21]">
                      {activeConversation.display_name}
                    </h3>
                    <p className="text-xs text-[#667781] mt-0.5">
                      {activeConversation.is_group
                        ? activeConversation.group_description
                        : activeConversation.phone}
                    </p>
                  </div>

                  {activeConversation.contact && (
                    <div className="p-4 space-y-4 text-sm">
                      <div>
                        <div className="text-xs font-medium text-[#667781] uppercase mb-1">
                          Organization
                        </div>
                        <div className="text-[#111B21]">
                          {activeConversation.contact.company || "Not specified"}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-medium text-[#667781] uppercase mb-1">
                          Email
                        </div>
                        <div className="text-[#111B21]">
                          {activeConversation.contact.email || "Not specified"}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-medium text-[#667781] uppercase mb-1.5">
                          Customer Tags
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {activeConversation.contact.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2.5 py-0.5 rounded-full bg-[#E7FCE3] text-[#075E54] text-xs font-medium"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-medium text-[#667781] uppercase mb-1">
                          Assigned Agent
                        </div>
                        <div className="text-[#111B21]">{activeConversation.assigned_to}</div>
                      </div>
                    </div>
                  )}
                </aside>
              )}
            </div>

            {/* Reply Quote Bar */}
            {replyTo && (
              <div className="px-4 py-2 bg-[#F0F2F5] border-t border-[#E9EDEF] flex items-center justify-between gap-3">
                <div className="flex-1 min-w-0 px-3 py-1.5 bg-white rounded-md border-l-4 border-[#075E54]">
                  <div className="text-xs font-semibold text-[#075E54]">
                    Replying to {replyTo.sender_name || "message"}
                  </div>
                  <div className="text-xs text-[#667781] truncate">{replyTo.content}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="p-1.5 rounded-full text-[#667781] hover:bg-[#E9EDEF]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* 24-Hour Meta Customer Service Window Indicator */}
            {activeConversation && !activeConversation.is_group && (
              <div
                className={`px-4 py-1.5 border-t flex items-center justify-between gap-2 text-xs ${
                  activeConversation.customer_service_window_open
                    ? "bg-[#E7FCE3]/70 border-[#25D366]/25 text-[#075E54]"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      activeConversation.customer_service_window_open ? "bg-[#25D366]" : "bg-amber-500"
                    }`}
                  />
                  <span className="truncate font-medium">
                    {activeConversation.customer_service_window_open
                      ? `24h Customer Service Window open${
                          activeConversation.window_expires_at
                            ? ` (until ${formatListTimestamp(activeConversation.window_expires_at)} ${formatTime(activeConversation.window_expires_at)})`
                            : ""
                        }`
                      : "24h customer service window closed — Send an approved template message first"}
                  </span>
                </div>
                {!activeConversation.customer_service_window_open && (
                  <button
                    type="button"
                    onClick={() => setTemplatePickerOpen(true)}
                    className="px-2.5 py-1 rounded-md bg-[#075E54] hover:bg-[#064e46] text-white text-[11px] font-semibold shrink-0"
                  >
                    Send Template
                  </button>
                )}
              </div>
            )}

            {/* Composer Footer */}
            <footer className="px-3 sm:px-4 py-2.5 bg-[#F0F2F5] border-t border-[#E9EDEF] relative z-20">
              {/* Hidden file inputs */}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f, "image");
                  e.target.value = "";
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f, "video");
                  e.target.value = "";
                }}
              />
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f, "document");
                  e.target.value = "";
                }}
              />

              {/* Attachment Popover */}
              {attachMenuOpen && (
                <div className="absolute bottom-16 left-4 w-56 bg-white rounded-xl shadow-lg border border-[#E9EDEF] py-2 z-30">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-3"
                  >
                    <ImageIcon className="w-4 h-4 text-[#075E54]" />
                    <span>Upload Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-3"
                  >
                    <Film className="w-4 h-4 text-[#075E54]" />
                    <span>Upload Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-3"
                  >
                    <FileText className="w-4 h-4 text-[#128C7E]" />
                    <span>Upload Document</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTemplatePickerOpen(true);
                      setAttachMenuOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#111B21] hover:bg-[#F0F2F5] flex items-center gap-3"
                  >
                    <Sparkles className="w-4 h-4 text-[#25D366]" />
                    <span>Insert Approved Template</span>
                  </button>
                </div>
              )}

              {isRecording ? (
                <div className="flex items-center justify-between gap-3 bg-white rounded-lg px-4 py-2 border border-[#E9EDEF]">
                  <button
                    type="button"
                    onClick={() => stopRecording(false)}
                    className="p-1.5 rounded-full text-red-500 hover:bg-red-50"
                    title="Discard recording"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <div className="flex items-center gap-3 flex-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-sm font-medium text-[#111B21]">
                      Recording voice note {formatTimer(recordingSeconds)}
                    </span>
                    <div className="hidden sm:flex items-center gap-1">
                      {[6, 12, 9, 15, 7, 13, 10, 14, 8, 11].map((h, idx) => (
                        <span
                          key={idx}
                          className="w-1 bg-[#25D366] rounded-full animate-pulse"
                          style={{ height: `${h}px` }}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => stopRecording(true)}
                    className="p-2 rounded-full bg-[#25D366] text-white hover:bg-[#1ebe5d] transition-colors"
                    title="Send voice message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAttachMenuOpen((prev) => !prev)}
                    className="p-2.5 rounded-full text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#111B21] transition-colors shrink-0"
                    title="Attach file or template"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>

                  <div className="flex-1 bg-white rounded-lg border border-[#E9EDEF] px-3.5 py-2 flex items-center">
                    <textarea
                      rows={1}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSendText();
                        }
                      }}
                      placeholder="Type a message"
                      className="w-full resize-none bg-transparent text-sm text-[#111B21] placeholder:text-[#667781] focus:outline-none max-h-28"
                    />
                  </div>

                  {draft.trim() ? (
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleSendText()}
                      className="p-2.5 rounded-full bg-[#075E54] text-white hover:bg-[#064e46] transition-colors shrink-0 disabled:opacity-60"
                      title="Send message"
                    >
                      <Send className="w-5 h-5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="p-2.5 rounded-full text-[#54656F] hover:bg-[#E9EDEF] hover:text-[#075E54] transition-colors shrink-0"
                      title="Record voice message"
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  )}
                </div>
              )}
            </footer>
          </>
        )}
      </section>

      {/* TEMPLATE PICKER MODAL */}
      {templatePickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">Insert Approved WhatsApp Template</h3>
              <button type="button" onClick={() => setTemplatePickerOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>
            <div className="p-4 max-h-96 overflow-y-auto space-y-2.5">
              {templates
                .filter((t) => t.status === "APPROVED")
                .map((t) => (
                  <div
                    key={t.id}
                    className="w-full text-left p-3.5 rounded-lg border border-[#E9EDEF] hover:border-[#075E54] bg-white transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#111B21] truncate">{t.name}</span>
                      <span className="px-2 py-0.5 rounded bg-[#E7FCE3] text-[#075E54] text-[10px] font-semibold shrink-0">
                        {t.category} · {t.language || "en_US"}
                      </span>
                    </div>
                    <p className="text-xs text-[#667781] line-clamp-2">{t.body_text}</p>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => insertTemplateIntoComposer(t)}
                        className="px-2.5 py-1 rounded-md border border-[#D1D7DB] text-[11px] font-medium text-[#111B21] hover:bg-[#F0F2F5]"
                      >
                        Insert as Text
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => handleSendTemplate(t)}
                        className="px-3 py-1 rounded-md bg-[#075E54] hover:bg-[#064e46] text-white text-[11px] font-semibold disabled:opacity-60"
                      >
                        Send via Meta API
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* FORWARD MESSAGE MODAL */}
      {forwardMsg && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">Forward message to</h3>
              <button type="button" onClick={() => setForwardMsg(null)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>
            <div className="p-4 max-h-80 overflow-y-auto space-y-1.5">
              {conversations.map((c) => {
                const checked = forwardTargets.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setForwardTargets((prev) =>
                        checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                      )
                    }
                    className={`w-full flex items-center justify-between p-2.5 rounded-lg border transition-colors ${
                      checked ? "border-[#075E54] bg-[#E7FCE3]/50" : "border-transparent hover:bg-[#F0F2F5]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Avatar name={c.display_name} color={c.avatar_color} size="sm" isGroup={c.is_group} />
                      <div className="text-left">
                        <div className="text-sm font-medium text-[#111B21]">{c.display_name}</div>
                        <div className="text-xs text-[#667781]">{c.phone || "Group chat"}</div>
                      </div>
                    </div>
                    {checked && <Check className="w-4 h-4 text-[#075E54]" />}
                  </button>
                );
              })}
            </div>
            <div className="px-5 py-3 bg-[#F0F2F5] border-t border-[#E9EDEF] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setForwardMsg(null)}
                className="px-4 py-2 rounded-lg text-sm text-[#54656F] hover:bg-[#E9EDEF]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!forwardTargets.length}
                onClick={handleForwardSubmit}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#075E54] text-white hover:bg-[#064e46] disabled:opacity-50"
              >
                Forward ({forwardTargets.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SIMULATE CUSTOMER MESSAGE MODAL */}
      {simModalOpen && activeConversation && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h3 className="font-semibold text-[#111B21]">Simulate Incoming Customer Reply</h3>
              <button type="button" onClick={() => setSimModalOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-[#667781]">
                Test active keyword and welcome automation flows by simulating a WhatsApp message from{" "}
                <strong className="text-[#111B21]">{activeConversation.display_name}</strong>. Try keywords like{" "}
                <code>hi</code>, <code>pricing</code>, <code>help</code>, or <code>order</code>.
              </p>
              <input
                type="text"
                value={simText}
                onChange={(e) => setSimText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
              />
              <div className="flex flex-wrap gap-1.5">
                {["Hi there", "Need pricing for enterprise", "Help with webhook issue", "Track my order"].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSimText(preset)}
                      className="px-2.5 py-1 rounded bg-[#F0F2F5] hover:bg-[#E9EDEF] text-xs text-[#111B21]"
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            </div>
            <div className="px-5 py-3 bg-[#F0F2F5] border-t border-[#E9EDEF] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSimModalOpen(false)}
                className="px-4 py-2 rounded-lg text-sm text-[#54656F]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSimulateIncoming()}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-[#25D366] text-white hover:bg-[#1ebe5d]"
              >
                Send Incoming Event
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEW CHAT / NEW GROUP MODAL */}
      {newChatModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNewChatMode("direct")}
                  className={`px-3 py-1 rounded-md text-xs font-semibold ${
                    newChatMode === "direct" ? "bg-[#075E54] text-white" : "bg-[#F0F2F5] text-[#54656F]"
                  }`}
                >
                  Direct Chat
                </button>
                <button
                  type="button"
                  onClick={() => setNewChatMode("group")}
                  className={`px-3 py-1 rounded-md text-xs font-semibold ${
                    newChatMode === "group" ? "bg-[#075E54] text-white" : "bg-[#F0F2F5] text-[#54656F]"
                  }`}
                >
                  New Group
                </button>
              </div>
              <button type="button" onClick={() => setNewChatModalOpen(false)}>
                <X className="w-5 h-5 text-[#667781]" />
              </button>
            </div>

            {newChatMode === "group" && (
              <div className="px-5 pt-4">
                <label className="block text-xs font-medium text-[#667781] mb-1">Group Subject</label>
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g., VIP Launch Support"
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm focus:outline-none focus:border-[#075E54]"
                />
              </div>
            )}

            <div className="p-4 max-h-72 overflow-y-auto space-y-1">
              {contacts.map((c) => {
                const selected = newGroupMembers.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      if (newChatMode === "direct") {
                        handleCreateChat(c.id);
                      } else {
                        setNewGroupMembers((prev) =>
                          selected ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        );
                      }
                    }}
                    className={`w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-[#F0F2F5] ${
                      selected ? "bg-[#E7FCE3]/60" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Avatar name={c.name} color={c.avatar_color} size="sm" isOnline={c.is_online} />
                      <div className="text-left">
                        <div className="text-sm font-medium text-[#111B21]">{c.name}</div>
                        <div className="text-xs text-[#667781]">
                          {c.phone} {c.company ? `• ${c.company}` : ""}
                        </div>
                      </div>
                    </div>
                    {newChatMode === "group" ? (
                      selected && <Check className="w-4 h-4 text-[#075E54]" />
                    ) : (
                      <UserPlus className="w-4 h-4 text-[#667781]" />
                    )}
                  </button>
                );
              })}
            </div>

            {newChatMode === "group" && (
              <div className="px-5 py-3 bg-[#F0F2F5] border-t border-[#E9EDEF] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewChatModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm text-[#54656F]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateChat()}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-[#075E54] text-white"
                >
                  Create Group ({newGroupMembers.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VOICE / VIDEO CALL MODAL */}
      {activeCall && (
        <div className="fixed inset-0 z-50 bg-[#0B141A]/85 flex items-center justify-center p-4">
          <div className="bg-[#111B21] text-white rounded-2xl shadow-2xl w-full max-w-sm p-8 flex flex-col items-center text-center border border-white/10">
            <div className="text-xs uppercase tracking-widest text-[#25D366] font-semibold mb-4">
              WhatsApp {activeCall.mode === "video" ? "Video Call" : "Voice Call"}
            </div>
            <Avatar name={activeCall.name} color={activeCall.color} size="lg" />
            <h3 className="mt-4 text-xl font-semibold">{activeCall.name}</h3>
            <p className="mt-1 text-sm text-[#8696A0]">
              {activeCall.seconds < 2 ? "Calling..." : formatTimer(activeCall.seconds)}
            </p>

            {activeCall.mode === "video" && !activeCall.videoOff && (
              <div className="mt-5 w-full h-32 rounded-xl bg-[#202C33] border border-white/10 flex items-center justify-center text-xs text-[#8696A0]">
                Encrypted HD Video Stream Active
              </div>
            )}

            <div className="mt-8 flex items-center gap-4">
              <button
                type="button"
                onClick={() =>
                  setActiveCall((p) => (p ? { ...p, muted: !p.muted } : null))
                }
                className={`p-3.5 rounded-full transition-colors ${
                  activeCall.muted ? "bg-white text-[#111B21]" : "bg-[#202C33] hover:bg-[#2A3942]"
                }`}
                title={activeCall.muted ? "Unmute" : "Mute"}
              >
                {activeCall.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              {activeCall.mode === "video" && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveCall((p) => (p ? { ...p, videoOff: !p.videoOff } : null))
                  }
                  className={`p-3.5 rounded-full transition-colors ${
                    activeCall.videoOff ? "bg-white text-[#111B21]" : "bg-[#202C33] hover:bg-[#2A3942]"
                  }`}
                  title="Toggle camera"
                >
                  {activeCall.videoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
              )}

              <button
                type="button"
                className="p-3.5 rounded-full bg-[#202C33] hover:bg-[#2A3942]"
                title="Speaker"
              >
                <Volume2 className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveCall(null);
                  onNotify("info", "Call ended");
                }}
                className="p-3.5 rounded-full bg-red-600 hover:bg-red-700 text-white"
                title="End call"
              >
                <PhoneOff className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
