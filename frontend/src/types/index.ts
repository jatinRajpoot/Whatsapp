export type NavSection =
  | "clinic_dashboard"
  | "enquiries"
  | "patients"
  | "appointments"
  | "teachers"
  | "payments"
  | "payment_slips"
  | "checklist"
  | "followups"
  | "feedback"
  | "wa_history"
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
  role: "Admin" | "Receptionist" | "Teacher/Therapist" | "Manager" | "Agent" | "Viewer";
  status: "Active" | "Invited";
  avatar_color: string;
  last_active: string;
}

// =====================================================================
// Clinic Management Types
// =====================================================================

export interface ClinicSettings {
  id?: number;
  clinic_name: string;
  clinic_address: string;
  clinic_phone: string;
  clinic_email: string;
  clinic_reg_number: string;
  currency: string;
  receipt_prefix: string;
  patient_id_prefix: string;
  auto_create_patient_account: boolean;
  send_welcome_whatsapp: boolean;
  send_appointment_confirmation: boolean;
  send_payment_receipt_whatsapp: boolean;
  reminder_hours_before: number;
  followup_delay_hours: number;
  feedback_delay_hours: number;
  welcome_template_name: string;
  appointment_template_name: string;
  reminder_template_name: string;
  followup_template_name: string;
  feedback_template_name: string;
  payment_template_name: string;
  public_app_url: string;
  updated_at?: string;
}

export interface TherapyService {
  id: number;
  name: string;
  code: string;
  duration_minutes: number;
  fee_amount: number;
  description: string;
  is_active: boolean;
}

export interface Patient {
  id: number;
  patient_code: string;
  name: string;
  guardian_name: string;
  phone: string;
  email: string;
  age: string;
  gender: string;
  date_of_birth: string;
  address: string;
  medical_notes: string;
  primary_service: string;
  status: "Active" | "Inactive";
  creation_source: "automatic" | "manual" | "enquiry";
  contact_id: number | null;
  enquiry_id: number | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface EnquiryFollowUp {
  id: number;
  enquiry_id: number;
  note: string;
  outcome: string;
  next_follow_up_date: string;
  status_after: string;
  created_by: string;
  created_at: string;
}

export type EnquiryStatus =
  | "New"
  | "Contacted"
  | "Interested"
  | "Follow-up Required"
  | "Converted"
  | "Not Interested";

export interface PatientEnquiry {
  id: number;
  enquiry_code: string;
  patient_name: string;
  guardian_name: string;
  phone: string;
  email: string;
  age: string;
  gender: string;
  enquiry_date: string;
  required_service: string;
  preferred_time_slot: string;
  enquiry_source: string;
  notes: string;
  status: EnquiryStatus;
  follow_up_date: string;
  assigned_to: string;
  converted_patient_id: number | null;
  converted_patient_code: string | null;
  follow_up_count: number;
  follow_ups?: EnquiryFollowUp[];
  created_at: string;
  updated_at: string;
}

export interface Teacher {
  id: number;
  employee_id: string;
  name: string;
  phone: string;
  email: string;
  specialization: string;
  qualifications: string;
  available_days: string[];
  available_start: string;
  available_end: string;
  assigned_services: string[];
  status: "Active" | "Inactive";
  is_active: boolean;
  avatar_color: string;
  notes: string;
  available?: boolean;
  availability_reason?: string;
}

export interface AssignedTeacherSummary {
  id: number;
  employee_id: string;
  name: string;
  specialization: string;
  phone: string;
  avatar_color: string;
  role_label: string;
  status: string;
}

export interface TeacherAssignmentHistoryItem {
  id: number;
  appointment_id: number;
  teacher_id: number | null;
  action: "assigned" | "removed" | "replaced";
  teacher_name: string;
  previous_teacher_name: string;
  performed_by: string;
  notes: string;
  created_at: string;
}

export interface Appointment {
  id: number;
  appointment_code: string;
  patient_id: number;
  patient_code: string;
  patient_name: string;
  guardian_name: string;
  patient_phone: string;
  service_id: number | null;
  service_name: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  status: "Scheduled" | "Confirmed" | "Completed" | "Cancelled" | "Rescheduled" | "No-Show";
  attendance_status: "Pending" | "Present" | "Absent";
  is_first_session: boolean;
  fee_amount: number;
  notes: string;
  teachers: AssignedTeacherSummary[];
  teacher_ids: number[];
  teacher_names: string;
  assignment_history?: TeacherAssignmentHistoryItem[];
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: number;
  payment_code: string;
  patient_id: number;
  patient_code: string;
  patient_name: string;
  guardian_name: string;
  phone: string;
  appointment_id: number | null;
  appointment_code: string | null;
  service_details: string;
  amount: number;
  payment_date: string;
  payment_mode: string;
  transaction_id: string;
  status: "Paid" | "Pending" | "Partial" | "Refunded" | "Failed";
  notes: string;
  recorded_by: string;
  has_slip: boolean;
  receipt_number: string | null;
  slip_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentSlip {
  id: number;
  receipt_number: string;
  payment_id: number;
  patient_id: number;
  patient_code: string;
  patient_name: string;
  guardian_name: string;
  phone: string;
  payment_date: string;
  amount: number;
  payment_mode: string;
  service_details: string;
  transaction_id: string;
  payment_status: string;
  generation_mode: "automatic" | "manual";
  issued_by: string;
  issued_at: string;
}

export interface DailyChecklistRow {
  item_id: number;
  title: string;
  description: string;
  category: string;
  sort_order: number;
  is_completed: boolean;
  completed_by: string;
  completed_at: string | null;
  notes: string;
}

export interface ChecklistItemConfig {
  id: number;
  title: string;
  description: string;
  category: string;
  sort_order: number;
  is_active: boolean;
}

export interface ChecklistHistoryDay {
  date: string;
  completed: number;
  pending: number;
  total: number;
  percentage: number;
}

export interface FollowUpRule {
  id: number;
  name: string;
  trigger_event: string;
  delay_hours: number;
  template_name: string;
  message_body: string;
  use_template: boolean;
  is_active: boolean;
}

export interface FollowUpMessageLog {
  id: number;
  rule_id: number | null;
  patient_id: number | null;
  patient_code: string | null;
  appointment_id: number | null;
  conversation_id: number | null;
  recipient_name: string;
  phone: string;
  message_type: string;
  template_name: string;
  content: string;
  delivery_mode: "live_template" | "live_text" | "sandbox";
  status: string;
  wa_message_id: string;
  error_message: string;
  retry_count: number;
  scheduled_for: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface FeedbackRequestItem {
  id: number;
  token: string;
  feedback_url: string;
  patient_id: number;
  patient_name: string;
  guardian_name: string;
  phone: string;
  appointment_id: number | null;
  appointment_code: string | null;
  therapist_names: string;
  appointment_date: string;
  is_submitted: boolean;
  sent_at: string | null;
  created_at: string;
}

export interface PatientFeedbackItem {
  id: number;
  request_id: number | null;
  patient_id: number;
  patient_code: string;
  appointment_id: number | null;
  patient_name: string;
  guardian_name: string;
  therapist_name: string;
  appointment_date: string;
  overall_rating: number;
  staff_rating: number;
  therapy_rating: number;
  average_rating: number;
  comments: string;
  submitted_at: string;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  pages: number;
}
