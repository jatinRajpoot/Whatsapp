export type NavSection =
  | "chats"
  | "status"
  | "channels"
  | "communities"
  | "archived"
  | "contacts"
  | "broadcasts"
  | "groups"
  | "automation"
  | "scheduled"
  | "campaigns"
  | "templates"
  | "analytics"
  | "settings";

export interface Contact {
  id: number;
  name: string;
  phone: string;
  email: string;
  company: string;
  segment: string;
  tags: string[];
  custom_fields: Record<string, string>;
  avatar_color: string;
  is_online: boolean;
  last_seen: string | null;
  notes: string;
  created_at: string;
}

export interface Conversation {
  id: number;
  contact_id: number | null;
  contact: Contact | null;
  is_group: boolean;
  group_name: string;
  group_description: string;
  group_members: number[];
  display_name: string;
  avatar_color: string;
  is_online: boolean;
  last_seen: string | null;
  phone: string;
  is_pinned: boolean;
  is_favorite: boolean;
  is_archived: boolean;
  unread_count: number;
  status: string;
  assigned_to: string;
  last_message_preview: string;
  last_message_status: "sent" | "delivered" | "read" | "failed";
  last_message_sender: "agent" | "contact" | "system" | "automation";
  last_message_at: string;
  last_inbound_at?: string | null;
  customer_service_window_open?: boolean;
  window_expires_at?: string | null;
}

export interface InteractiveData {
  type: "buttons" | "list";
  header?: string;
  body: string;
  footer?: string;
  button_label?: string;
  buttons?: { id: string; title: string }[];
  sections?: { title: string; rows: { id: string; title: string; description?: string }[] }[];
}

export interface Message {
  id: number;
  conversation_id: number;
  sender_type: "agent" | "contact" | "automation" | "system";
  sender_name: string;
  content: string;
  msg_type: "text" | "image" | "video" | "document" | "audio" | "interactive" | "template";
  media_url: string;
  media_name: string;
  media_size: string;
  audio_duration: string;
  status: "sent" | "delivered" | "read" | "failed";
  wa_message_id?: string;
  error_message?: string;
  reply_to_id: number | null;
  reply_preview: { sender: string; content: string } | null;
  forwarded_from: boolean;
  interactive_data: InteractiveData | null;
  created_at: string;
}

export interface BroadcastList {
  id: number;
  name: string;
  description: string;
  contact_ids: number[];
  total_sent: number;
  last_sent_at: string | null;
  created_at: string;
}

export type WorkflowNodeType =
  | "trigger"
  | "message"
  | "delay"
  | "condition"
  | "interactive_buttons"
  | "interactive_list"
  | "tag_contact";

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  label: string;
  x: number;
  y: number;
  data: Record<string, any>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  condition?: "true" | "false";
  label?: string;
}

export interface Automation {
  id: number;
  name: string;
  description: string;
  category: string;
  is_active: boolean;
  is_published: boolean;
  trigger_type: string;
  trigger_keywords: string[];
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  executions_count: number;
  success_count: number;
  updated_at: string;
  created_at: string;
}

export interface Template {
  id: number;
  name: string;
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
  language: string;
  header_type: "NONE" | "TEXT" | "IMAGE" | "DOCUMENT";
  header_text: string;
  body_text: string;
  footer_text: string;
  buttons: { type: string; text: string }[];
  sample_values: string[];
  status: "APPROVED" | "PENDING" | "REJECTED";
  usage_count: number;
  created_at: string;
}

export interface Campaign {
  id: number;
  name: string;
  template_id: number | null;
  template_name: string;
  target_type: string;
  target_value: string;
  total_recipients: number;
  sent_count: number;
  delivered_count: number;
  read_count: number;
  failed_count: number;
  status: "Completed" | "Running" | "Scheduled" | "Draft" | "Failed";
  scheduled_at: string | null;
  created_at: string;
}

export interface CampaignLog {
  id: number;
  campaign_id: number;
  contact_id: number | null;
  contact_name: string;
  phone: string;
  status: "sent" | "delivered" | "read" | "failed";
  error_message: string;
  sent_at: string;
}

export interface DailyMetric {
  id: number;
  date_label: string;
  date_iso: string;
  messages_sent: number;
  messages_received: number;
  delivered: number;
  read: number;
  replied: number;
  failed: number;
  automation_triggered: number;
}

export interface ActivityLog {
  id: number;
  event_type: string;
  title: string;
  description: string;
  status: "success" | "warning" | "error" | "info";
  created_at: string;
}

export interface IntegrationSettings {
  id?: number;
  business_name: string;
  profile_status: string;
  profile_email: string;
  phone_number_display: string;
  phone_number_id: string;
  waba_id: string;
  api_version: string;
  webhook_url: string;
  has_webhook_verify_token: boolean;
  webhook_verify_token_masked: string;
  has_access_token: boolean;
  access_token_masked: string;
  connection_status: string;
  business_hours_enabled: boolean;
  business_hours_start: string;
  business_hours_end: string;
  away_message_enabled: boolean;
  notification_sound?: boolean;
  desktop_notifications?: boolean;
  email_alerts?: boolean;
  meta_app_id?: string;
  meta_business_id?: string;
  has_meta_app_secret?: boolean;
  meta_app_secret_masked?: string;
  updated_at?: string;
}

export interface UserAccount {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: string;
  whatsapp_connected: boolean;
  whatsapp_mode: "none" | "demo" | "live";
  connected_phone: string;
  created_at: string;
}

export interface StatusUpdate {
  id: number;
  author_name: string;
  author_color: string;
  caption: string;
  bg_color: string;
  views_count: number;
  created_at: string;
}

export interface Channel {
  id: number;
  name: string;
  description: string;
  followers_count: number;
  verified: boolean;
  last_post: string;
  created_at: string;
}

export interface ScheduledMessage {
  id: number;
  conversation_id: number;
  recipient_name: string;
  content: string;
  scheduled_for: string;
  status: string;
  created_at: string;
}

export interface TeamMember {
  id: number;
  name: string;
  email: string;
  role: "Admin" | "Manager" | "Agent" | "Viewer";
  status: "Active" | "Invited";
  avatar_color: string;
  last_active: string;
}
