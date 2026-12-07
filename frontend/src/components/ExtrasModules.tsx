"use client";

import React, { useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  CircleDot,
  Eye,
  Plus,
  Radio,
  Send,
  Trash2,
} from "lucide-react";
import { apiRequest, formatListTimestamp, formatTime } from "@/lib/api";
import { Channel, Conversation, ScheduledMessage, StatusUpdate } from "@/types";
import { Avatar } from "./WhatsAppIcons";

export function StatusModule({
  onNotify,
}: {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}) {
  const [statuses, setStatuses] = useState<StatusUpdate[]>([]);
  const [selected, setSelected] = useState<StatusUpdate | null>(null);
  const [caption, setCaption] = useState("");
  const [bgColor, setBgColor] = useState("#075E54");

  useEffect(() => {
    apiRequest<{ statuses: StatusUpdate[] }>("/api/statuses")
      .then((res) => {
        setStatuses(res.statuses);
        if (res.statuses[0]) setSelected(res.statuses[0]);
      })
      .catch((err) => onNotify("error", err.message));
  }, []);

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim()) return;
    try {
      const res = await apiRequest<{ status_item: StatusUpdate }>("/api/statuses", {
        method: "POST",
        body: JSON.stringify({ caption: caption.trim(), bg_color: bgColor }),
      });
      setStatuses((prev) => [res.status_item, ...prev]);
      setSelected(res.status_item);
      setCaption("");
      onNotify("success", "Status update published");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center gap-3 shrink-0">
        <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
          <CircleDot className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">Status Updates</h1>
          <p className="text-xs text-[#667781] hidden sm:block">
            Publish business announcements and view recent customer status updates
          </p>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <aside className="w-full md:w-80 bg-white border-b md:border-b-0 md:border-r border-[#E9EDEF] p-4 space-y-4 overflow-y-auto shrink-0">
          <form onSubmit={handlePost} className="space-y-2.5 p-3 rounded-xl bg-[#F8F9FA] border border-[#E9EDEF]">
            <div className="text-xs font-semibold text-[#111B21]">Post New Status</div>
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Share a 24-hour status update..."
              className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-xs bg-white focus:outline-none focus:border-[#075E54]"
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {["#075E54", "#128C7E", "#1F7A8C", "#2B6CB0"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Select background color ${c}`}
                    onClick={() => setBgColor(c)}
                    className={`w-5 h-5 rounded-full border-2 ${
                      bgColor === c ? "border-[#111B21]" : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#075E54] text-white text-xs font-semibold"
              >
                Publish
              </button>
            </div>
          </form>

          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#667781] px-1">
              Recent Updates
            </div>
            {statuses.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelected(st)}
                className={`w-full p-2.5 rounded-lg flex items-center gap-3 text-left transition-colors ${
                  selected?.id === st.id ? "bg-[#F0F2F5]" : "hover:bg-[#F8F9FA]"
                }`}
              >
                <div className="p-0.5 rounded-full ring-2 ring-[#25D366]">
                  <Avatar name={st.author_name} color={st.author_color} size="sm" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-[#111B21] truncate">{st.author_name}</div>
                  <div className="text-xs text-[#667781]">
                    {formatListTimestamp(st.created_at)} at {formatTime(st.created_at)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </aside>

        <main className="flex-1 flex items-center justify-center p-6 bg-[#111B21]">
          {selected ? (
            <div
              className="max-w-md w-full rounded-2xl p-8 text-white shadow-2xl border border-white/15 flex flex-col justify-between min-h-[340px]"
              style={{ backgroundColor: selected.bg_color }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Avatar name={selected.author_name} color="#111B21" size="sm" />
                  <div>
                    <div className="text-sm font-semibold">{selected.author_name}</div>
                    <div className="text-[11px] text-white/80">
                      {formatListTimestamp(selected.created_at)} {formatTime(selected.created_at)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs text-white/90">
                  <Eye className="w-4 h-4" />
                  <span>{selected.views_count}</span>
                </div>
              </div>
              <p className="text-xl font-medium leading-relaxed text-center my-8">
                {selected.caption}
              </p>
              <div className="text-center text-[11px] text-white/75 uppercase tracking-wider">
                WhatsApp Business Status Preview
              </div>
            </div>
          ) : (
            <div className="text-sm text-[#8696A0]">Select a status update to view.</div>
          )}
        </main>
      </div>
    </div>
  );
}

export function ChannelsModule({
  onNotify,
}: {
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selected, setSelected] = useState<Channel | null>(null);
  const [postText, setPostText] = useState("");
  const [newChannelName, setNewChannelName] = useState("");

  useEffect(() => {
    apiRequest<{ channels: Channel[] }>("/api/channels")
      .then((res) => {
        setChannels(res.channels);
        if (res.channels[0]) setSelected(res.channels[0]);
      })
      .catch((err) => onNotify("error", err.message));
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    try {
      const res = await apiRequest<{ channel: Channel }>("/api/channels", {
        method: "POST",
        body: JSON.stringify({ name: newChannelName.trim(), description: "Official WhatsApp Channel" }),
      });
      setChannels((prev) => [res.channel, ...prev]);
      setSelected(res.channel);
      setNewChannelName("");
      onNotify("success", "Channel created");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handlePublish = async () => {
    if (!selected || !postText.trim()) return;
    try {
      const res = await apiRequest<{ channel: Channel }>(`/api/channels/${selected.id}/post`, {
        method: "POST",
        body: JSON.stringify({ content: postText.trim() }),
      });
      setChannels((prev) => prev.map((c) => (c.id === res.channel.id ? res.channel : c)));
      setSelected(res.channel);
      setPostText("");
      onNotify("success", "Channel update published");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center gap-3 shrink-0">
        <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
          <Radio className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">WhatsApp Channels</h1>
          <p className="text-xs text-[#667781] hidden sm:block">
            One-to-many public follower channels for product bulletins and service advisories
          </p>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <aside className="w-full md:w-80 bg-white border-b md:border-b-0 md:border-r border-[#E9EDEF] p-4 space-y-4 overflow-y-auto shrink-0">
          <form onSubmit={handleCreate} className="flex gap-2">
            <input
              type="text"
              value={newChannelName}
              onChange={(e) => setNewChannelName(e.target.value)}
              placeholder="New channel name..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-[#D1D7DB] text-xs"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#075E54] text-white text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>

          <div className="space-y-1.5">
            {channels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelected(ch)}
                className={`w-full p-3 rounded-lg border text-left transition-colors ${
                  selected?.id === ch.id
                    ? "bg-[#F0F2F5] border-[#075E54]/40"
                    : "border-transparent hover:bg-[#F8F9FA]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#111B21] truncate">{ch.name}</span>
                  {ch.verified && <CheckCircle2 className="w-4 h-4 text-[#25D366] shrink-0" />}
                </div>
                <div className="text-xs text-[#667781] mt-0.5">
                  {ch.followers_count.toLocaleString()} followers
                </div>
              </button>
            ))}
          </div>
        </aside>

        <main className="flex-1 p-6 overflow-y-auto">
          {selected ? (
            <div className="max-w-2xl mx-auto space-y-5">
              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-[#111B21]">{selected.name}</h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E7FCE3] text-[#075E54] text-xs font-semibold">
                    {selected.followers_count.toLocaleString()} Followers
                  </span>
                </div>
                <p className="text-xs text-[#667781] mt-1">{selected.description}</p>
                <div className="mt-4 p-4 rounded-xl wa-chat-wallpaper border border-[#E9EDEF]">
                  <div className="bg-white rounded-lg p-3 shadow-sm text-sm text-[#111B21]">
                    <div className="text-[11px] font-semibold text-[#075E54] mb-1">Latest Update</div>
                    {selected.last_post}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm space-y-3">
                <div className="text-sm font-semibold text-[#111B21]">Post Channel Update</div>
                <textarea
                  rows={3}
                  value={postText}
                  onChange={(e) => setPostText(e.target.value)}
                  placeholder="Write an update for channel followers..."
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D1D7DB] text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handlePublish}
                    className="px-4 py-2 rounded-lg bg-[#075E54] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Publish Update</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-sm text-[#667781]">Select a channel.</div>
          )}
        </main>
      </div>
    </div>
  );
}

export function ScheduledMessagesModule({
  conversations,
  onNotify,
}: {
  conversations: Conversation[];
  onNotify: (type: "success" | "error" | "info", msg: string) => void;
}) {
  const [items, setItems] = useState<ScheduledMessage[]>([]);
  const [convId, setConvId] = useState<number>(conversations[0]?.id || 1);
  const [content, setContent] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");

  useEffect(() => {
    apiRequest<{ scheduled_messages: ScheduledMessage[] }>("/api/scheduled-messages")
      .then((res) => setItems(res.scheduled_messages))
      .catch((err) => onNotify("error", err.message));
  }, []);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || !scheduledFor) {
      onNotify("error", "Message content and date/time are required");
      return;
    }
    try {
      const res = await apiRequest<{ scheduled_message: ScheduledMessage }>("/api/scheduled-messages", {
        method: "POST",
        body: JSON.stringify({
          conversation_id: convId,
          content: content.trim(),
          scheduled_for: new Date(scheduledFor).toISOString(),
        }),
      });
      setItems((prev) => [...prev, res.scheduled_message]);
      setContent("");
      setScheduledFor("");
      onNotify("success", "Message scheduled");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  const handleCancel = async (id: number) => {
    try {
      await apiRequest(`/api/scheduled-messages/${id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((m) => m.id !== id));
      onNotify("info", "Scheduled message cancelled");
    } catch (err: any) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F0F2F5] overflow-hidden">
      <header className="h-[60px] px-4 sm:px-6 bg-white border-b border-[#E9EDEF] flex items-center gap-3 shrink-0">
        <div className="w-9 h-9 rounded-lg bg-[#075E54]/10 text-[#075E54] flex items-center justify-center">
          <Calendar className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#111B21]">Scheduled Messages</h1>
          <p className="text-xs text-[#667781] hidden sm:block">
            Queue timed follow-ups and appointment reminders for individual conversations
          </p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSchedule}
            className="lg:col-span-5 bg-white rounded-xl border border-[#E9EDEF] p-5 shadow-sm space-y-3.5 h-fit"
          >
            <h2 className="text-sm font-semibold text-[#111B21]">Schedule New Message</h2>
            <div>
              <label className="block text-xs font-medium text-[#54656F] mb-1">Recipient</label>
              <select
                value={convId}
                onChange={(e) => setConvId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm bg-white"
              >
                {conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#54656F] mb-1">Send Date & Time</label>
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#54656F] mb-1">Message</label>
              <textarea
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write message to queue..."
                className="w-full px-3 py-2 rounded-lg border border-[#D1D7DB] text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#075E54] text-white text-xs font-semibold hover:bg-[#064e46]"
            >
              Schedule Message
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-xl border border-[#E9EDEF] shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EDEF] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111B21]">Queued Messages</h2>
              <span className="text-xs text-[#667781]">{items.length} scheduled</span>
            </div>
            <div className="divide-y divide-[#F0F2F5]">
              {items.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#667781]">No messages queued.</div>
              ) : (
                items.map((item) => (
                  <div key={item.id} className="p-4 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-[#111B21]">{item.recipient_name}</div>
                      <p className="text-xs text-[#54656F] mt-1">{item.content}</p>
                      <div className="mt-1.5 text-[11px] text-[#075E54] font-medium">
                        Scheduled: {formatListTimestamp(item.scheduled_for)} at {formatTime(item.scheduled_for)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCancel(item.id)}
                      className="p-1.5 rounded-md text-[#667781] hover:text-red-600 hover:bg-red-50"
                      title="Cancel scheduled message"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
