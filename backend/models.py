from datetime import datetime, timedelta, timezone
import json
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


def utcnow():
    return datetime.now(timezone.utc)


def iso_dt(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


class TeamMember(db.Model):
    __tablename__ = "team_members"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(180), unique=True, nullable=False)
    role = db.Column(db.String(40), nullable=False, default="Agent")  # Admin, Manager, Agent, Viewer
    status = db.Column(db.String(40), nullable=False, default="Active")
    avatar_color = db.Column(db.String(20), nullable=False, default="#075E54")
    last_active = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "role": self.role,
            "status": self.status,
            "avatar_color": self.avatar_color,
            "last_active": iso_dt(self.last_active),
        }


class Contact(db.Model):
    __tablename__ = "contacts"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    phone = db.Column(db.String(40), unique=True, nullable=False)
    email = db.Column(db.String(180), default="")
    company = db.Column(db.String(140), default="")
    segment = db.Column(db.String(60), default="Customers")
    tags_json = db.Column(db.Text, default="[]")
    custom_fields_json = db.Column(db.Text, default="{}")
    avatar_color = db.Column(db.String(20), default="#075E54")
    is_online = db.Column(db.Boolean, default=False)
    last_seen = db.Column(db.DateTime, default=utcnow)
    notes = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "phone": self.phone,
            "email": self.email or "",
            "company": self.company or "",
            "segment": self.segment or "Customers",
            "tags": json.loads(self.tags_json or "[]"),
            "custom_fields": json.loads(self.custom_fields_json or "{}"),
            "avatar_color": self.avatar_color or "#075E54",
            "is_online": bool(self.is_online),
            "last_seen": iso_dt(self.last_seen),
            "notes": self.notes or "",
            "created_at": iso_dt(self.created_at),
        }


class Conversation(db.Model):
    __tablename__ = "conversations"
    id = db.Column(db.Integer, primary_key=True)
    contact_id = db.Column(db.Integer, db.ForeignKey("contacts.id"), nullable=True)
    is_group = db.Column(db.Boolean, default=False)
    group_name = db.Column(db.String(140), default="")
    group_description = db.Column(db.Text, default="")
    group_members_json = db.Column(db.Text, default="[]")
    is_pinned = db.Column(db.Boolean, default=False)
    is_favorite = db.Column(db.Boolean, default=False)
    is_archived = db.Column(db.Boolean, default=False)
    unread_count = db.Column(db.Integer, default=0)
    status = db.Column(db.String(30), default="open")
    assigned_to = db.Column(db.String(120), default="Unassigned")
    last_message_preview = db.Column(db.Text, default="")
    last_message_status = db.Column(db.String(20), default="read")
    last_message_sender = db.Column(db.String(20), default="contact")
    last_message_at = db.Column(db.DateTime, default=utcnow)

    contact = db.relationship("Contact", lazy="joined")

    def to_dict(self, last_inbound_at=None, _inbound_loaded=False):
        contact_data = self.contact.to_dict() if self.contact else None
        if not _inbound_loaded and not self.is_group and self.id:
            last_inbound_at = (
                db.session.query(db.func.max(Message.created_at))
                .filter(Message.conversation_id == self.id, Message.sender_type == "contact")
                .scalar()
            )
        window_open = False
        window_expires_at = None
        if not self.is_group and last_inbound_at is not None:
            inbound_utc = (
                last_inbound_at.replace(tzinfo=timezone.utc)
                if last_inbound_at.tzinfo is None
                else last_inbound_at
            )
            expires = inbound_utc + timedelta(hours=24)
            window_open = datetime.now(timezone.utc) < expires
            window_expires_at = iso_dt(expires)
        return {
            "id": self.id,
            "contact_id": self.contact_id,
            "contact": contact_data,
            "is_group": bool(self.is_group),
            "group_name": self.group_name or "",
            "group_description": self.group_description or "",
            "group_members": json.loads(self.group_members_json or "[]"),
            "display_name": self.group_name if self.is_group else (contact_data["name"] if contact_data else "Unknown"),
            "avatar_color": "#128C7E" if self.is_group else (contact_data["avatar_color"] if contact_data else "#075E54"),
            "is_online": False if self.is_group else (contact_data["is_online"] if contact_data else False),
            "last_seen": None if self.is_group else (contact_data["last_seen"] if contact_data else None),
            "phone": "" if self.is_group else (contact_data["phone"] if contact_data else ""),
            "is_pinned": bool(self.is_pinned),
            "is_favorite": bool(self.is_favorite),
            "is_archived": bool(self.is_archived),
            "unread_count": self.unread_count or 0,
            "status": self.status or "open",
            "assigned_to": self.assigned_to or "Unassigned",
            "last_message_preview": self.last_message_preview or "",
            "last_message_status": self.last_message_status or "read",
            "last_message_sender": self.last_message_sender or "contact",
            "last_message_at": iso_dt(self.last_message_at),
            "last_inbound_at": iso_dt(last_inbound_at),
            "customer_service_window_open": window_open,
            "window_expires_at": window_expires_at,
        }


class BroadcastList(db.Model):
    __tablename__ = "broadcast_lists"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    description = db.Column(db.Text, default="")
    contact_ids_json = db.Column(db.Text, default="[]")
    total_sent = db.Column(db.Integer, default=0)
    last_sent_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description or "",
            "contact_ids": json.loads(self.contact_ids_json or "[]"),
            "total_sent": self.total_sent or 0,
            "last_sent_at": iso_dt(self.last_sent_at),
            "created_at": iso_dt(self.created_at),
        }


class Message(db.Model):
    __tablename__ = "messages"
    id = db.Column(db.Integer, primary_key=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), nullable=False, index=True)
    sender_type = db.Column(db.String(20), nullable=False, default="agent")  # agent, contact, automation, system
    sender_name = db.Column(db.String(120), default="")
    content = db.Column(db.Text, default="")
    msg_type = db.Column(db.String(30), default="text")  # text, image, document, audio, interactive, template
    media_url = db.Column(db.Text, default="")
    media_name = db.Column(db.String(200), default="")
    media_size = db.Column(db.String(40), default="")
    audio_duration = db.Column(db.String(20), default="")
    status = db.Column(db.String(20), default="sent")  # sent, delivered, read, failed
    wa_message_id = db.Column(db.String(160), default="", index=True)
    error_message = db.Column(db.Text, default="")
    reply_to_id = db.Column(db.Integer, nullable=True)
    reply_preview_json = db.Column(db.Text, default="")
    forwarded_from = db.Column(db.Boolean, default=False)
    interactive_data_json = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "conversation_id": self.conversation_id,
            "sender_type": self.sender_type,
            "sender_name": self.sender_name or "",
            "content": self.content or "",
            "msg_type": self.msg_type or "text",
            "media_url": self.media_url or "",
            "media_name": self.media_name or "",
            "media_size": self.media_size or "",
            "audio_duration": self.audio_duration or "",
            "status": self.status or "sent",
            "wa_message_id": self.wa_message_id or "",
            "error_message": self.error_message or "",
            "reply_to_id": self.reply_to_id,
            "reply_preview": json.loads(self.reply_preview_json) if self.reply_preview_json else None,
            "forwarded_from": bool(self.forwarded_from),
            "interactive_data": json.loads(self.interactive_data_json) if self.interactive_data_json else None,
            "created_at": iso_dt(self.created_at),
        }


class Automation(db.Model):
    __tablename__ = "automations"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text, default="")
    category = db.Column(db.String(60), default="auto_reply")
    is_active = db.Column(db.Boolean, default=True)
    is_published = db.Column(db.Boolean, default=True)
    trigger_type = db.Column(db.String(60), default="keyword")
    trigger_keywords_json = db.Column(db.Text, default="[]")
    nodes_json = db.Column(db.Text, default="[]")
    edges_json = db.Column(db.Text, default="[]")
    executions_count = db.Column(db.Integer, default=0)
    success_count = db.Column(db.Integer, default=0)
    updated_at = db.Column(db.DateTime, default=utcnow)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description or "",
            "category": self.category or "auto_reply",
            "is_active": bool(self.is_active),
            "is_published": bool(self.is_published),
            "trigger_type": self.trigger_type or "keyword",
            "trigger_keywords": json.loads(self.trigger_keywords_json or "[]"),
            "nodes": json.loads(self.nodes_json or "[]"),
            "edges": json.loads(self.edges_json or "[]"),
            "executions_count": self.executions_count or 0,
            "success_count": self.success_count or 0,
            "updated_at": iso_dt(self.updated_at),
            "created_at": iso_dt(self.created_at),
        }


class Template(db.Model):
    __tablename__ = "templates"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), unique=True, nullable=False)
    category = db.Column(db.String(40), default="UTILITY")  # MARKETING, UTILITY, AUTHENTICATION
    language = db.Column(db.String(20), default="en_US")
    header_type = db.Column(db.String(20), default="NONE")  # NONE, TEXT, IMAGE, DOCUMENT
    header_text = db.Column(db.String(200), default="")
    body_text = db.Column(db.Text, nullable=False)
    footer_text = db.Column(db.String(120), default="")
    buttons_json = db.Column(db.Text, default="[]")
    sample_values_json = db.Column(db.Text, default="[]")
    status = db.Column(db.String(30), default="APPROVED")  # APPROVED, PENDING, REJECTED
    usage_count = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "category": self.category or "UTILITY",
            "language": self.language or "en_US",
            "header_type": self.header_type or "NONE",
            "header_text": self.header_text or "",
            "body_text": self.body_text or "",
            "footer_text": self.footer_text or "",
            "buttons": json.loads(self.buttons_json or "[]"),
            "sample_values": json.loads(self.sample_values_json or "[]"),
            "status": self.status or "APPROVED",
            "usage_count": self.usage_count or 0,
            "created_at": iso_dt(self.created_at),
        }


class Campaign(db.Model):
    __tablename__ = "campaigns"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    template_id = db.Column(db.Integer, db.ForeignKey("templates.id"), nullable=True)
    target_type = db.Column(db.String(40), default="segment")  # segment, group, upload
    target_value = db.Column(db.String(160), default="All Contacts")
    total_recipients = db.Column(db.Integer, default=0)
    sent_count = db.Column(db.Integer, default=0)
    delivered_count = db.Column(db.Integer, default=0)
    read_count = db.Column(db.Integer, default=0)
    failed_count = db.Column(db.Integer, default=0)
    status = db.Column(db.String(30), default="Draft")  # Completed, Running, Scheduled, Draft, Failed
    scheduled_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow)

    template = db.relationship("Template", lazy="joined")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "template_id": self.template_id,
            "template_name": self.template.name if self.template else "Custom Message",
            "target_type": self.target_type or "segment",
            "target_value": self.target_value or "",
            "total_recipients": self.total_recipients or 0,
            "sent_count": self.sent_count or 0,
            "delivered_count": self.delivered_count or 0,
            "read_count": self.read_count or 0,
            "failed_count": self.failed_count or 0,
            "status": self.status or "Draft",
            "scheduled_at": iso_dt(self.scheduled_at),
            "created_at": iso_dt(self.created_at),
        }


class CampaignLog(db.Model):
    __tablename__ = "campaign_logs"
    id = db.Column(db.Integer, primary_key=True)
    campaign_id = db.Column(db.Integer, db.ForeignKey("campaigns.id"), nullable=False, index=True)
    contact_id = db.Column(db.Integer, nullable=True)
    contact_name = db.Column(db.String(140), default="")
    phone = db.Column(db.String(40), nullable=False)
    status = db.Column(db.String(30), default="delivered")  # sent, delivered, read, failed
    error_message = db.Column(db.String(255), default="")
    sent_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "campaign_id": self.campaign_id,
            "contact_id": self.contact_id,
            "contact_name": self.contact_name or "",
            "phone": self.phone,
            "status": self.status,
            "error_message": self.error_message or "",
            "sent_at": iso_dt(self.sent_at),
        }


class ActivityLog(db.Model):
    __tablename__ = "activity_logs"
    id = db.Column(db.Integer, primary_key=True)
    event_type = db.Column(db.String(50), nullable=False)
    title = db.Column(db.String(180), nullable=False)
    description = db.Column(db.Text, default="")
    status = db.Column(db.String(30), default="info")  # success, warning, error, info
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "event_type": self.event_type,
            "title": self.title,
            "description": self.description or "",
            "status": self.status or "info",
            "created_at": iso_dt(self.created_at),
        }


class IntegrationSettings(db.Model):
    __tablename__ = "integration_settings"
    id = db.Column(db.Integer, primary_key=True)
    business_name = db.Column(db.String(160), default="Apex Commerce Solutions")
    profile_status = db.Column(db.String(200), default="Official WhatsApp Business Account")
    profile_email = db.Column(db.String(180), default="support@apexcommerce.io")
    phone_number_display = db.Column(db.String(40), default="+1 (415) 890-4420")
    phone_number_id = db.Column(db.String(100), default="")
    waba_id = db.Column(db.String(100), default="")
    api_version = db.Column(db.String(20), default="v20.0")
    webhook_url = db.Column(db.String(255), default="https://api.yourdomain.com/api/webhook/whatsapp")
    webhook_verify_token = db.Column(db.String(120), default="")
    # Stored server-side only; never serialized in full to the frontend.
    access_token_secret = db.Column(db.Text, default="")
    connection_status = db.Column(db.String(40), default="Connected")
    business_hours_enabled = db.Column(db.Boolean, default=True)
    business_hours_start = db.Column(db.String(10), default="09:00")
    business_hours_end = db.Column(db.String(10), default="18:00")
    away_message_enabled = db.Column(db.Boolean, default=True)
    notification_sound = db.Column(db.Boolean, default=True)
    desktop_notifications = db.Column(db.Boolean, default=True)
    email_alerts = db.Column(db.Boolean, default=False)
    updated_at = db.Column(db.DateTime, default=utcnow)

    @staticmethod
    def _mask_secret(secret):
        if not secret:
            return ""
        if len(secret) <= 8:
            return "*" * len(secret)
        return f"{secret[:4]}{'*' * 12}{secret[-4:]}"

    def to_safe_dict(self):
        return {
            "id": self.id,
            "business_name": self.business_name,
            "profile_status": self.profile_status,
            "profile_email": self.profile_email,
            "phone_number_display": self.phone_number_display,
            "phone_number_id": self.phone_number_id,
            "waba_id": self.waba_id,
            "api_version": self.api_version,
            "webhook_url": self.webhook_url,
            "has_webhook_verify_token": bool(self.webhook_verify_token),
            "webhook_verify_token_masked": self._mask_secret(self.webhook_verify_token),
            "has_access_token": bool(self.access_token_secret),
            "access_token_masked": self._mask_secret(self.access_token_secret),
            "connection_status": self.connection_status,
            "business_hours_enabled": bool(self.business_hours_enabled),
            "business_hours_start": self.business_hours_start,
            "business_hours_end": self.business_hours_end,
            "away_message_enabled": bool(self.away_message_enabled),
            "notification_sound": bool(self.notification_sound),
            "desktop_notifications": bool(self.desktop_notifications),
            "email_alerts": bool(self.email_alerts),
            "updated_at": iso_dt(self.updated_at),
        }


class DailyMetric(db.Model):
    __tablename__ = "daily_metrics"
    id = db.Column(db.Integer, primary_key=True)
    date_label = db.Column(db.String(20), nullable=False)
    date_iso = db.Column(db.String(20), nullable=False)
    messages_sent = db.Column(db.Integer, default=0)
    messages_received = db.Column(db.Integer, default=0)
    delivered = db.Column(db.Integer, default=0)
    read = db.Column(db.Integer, default=0)
    replied = db.Column(db.Integer, default=0)
    failed = db.Column(db.Integer, default=0)
    automation_triggered = db.Column(db.Integer, default=0)

    def to_dict(self):
        return {
            "id": self.id,
            "date_label": self.date_label,
            "date_iso": self.date_iso,
            "messages_sent": self.messages_sent,
            "messages_received": self.messages_received,
            "delivered": self.delivered,
            "read": self.read,
            "replied": self.replied,
            "failed": self.failed,
            "automation_triggered": self.automation_triggered,
        }


class UserAccount(db.Model):
    __tablename__ = "user_accounts"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    email = db.Column(db.String(180), unique=True, nullable=False)
    phone = db.Column(db.String(40), default="")
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(40), default="Admin")
    whatsapp_connected = db.Column(db.Boolean, default=False)
    whatsapp_mode = db.Column(db.String(20), default="none")  # none, demo, live
    connected_phone = db.Column(db.String(40), default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "phone": self.phone or "",
            "role": self.role or "Admin",
            "whatsapp_connected": bool(self.whatsapp_connected),
            "whatsapp_mode": self.whatsapp_mode or "none",
            "connected_phone": self.connected_phone or "",
            "created_at": iso_dt(self.created_at),
        }


class StatusUpdate(db.Model):
    __tablename__ = "status_updates"
    id = db.Column(db.Integer, primary_key=True)
    author_name = db.Column(db.String(140), nullable=False)
    author_color = db.Column(db.String(20), default="#075E54")
    caption = db.Column(db.Text, nullable=False)
    bg_color = db.Column(db.String(20), default="#075E54")
    views_count = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "author_name": self.author_name,
            "author_color": self.author_color,
            "caption": self.caption,
            "bg_color": self.bg_color,
            "views_count": self.views_count or 0,
            "created_at": iso_dt(self.created_at),
        }


class Channel(db.Model):
    __tablename__ = "channels"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    description = db.Column(db.Text, default="")
    followers_count = db.Column(db.Integer, default=0)
    verified = db.Column(db.Boolean, default=True)
    last_post = db.Column(db.Text, default="")
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description or "",
            "followers_count": self.followers_count or 0,
            "verified": bool(self.verified),
            "last_post": self.last_post or "",
            "created_at": iso_dt(self.created_at),
        }


class ScheduledMessage(db.Model):
    __tablename__ = "scheduled_messages"
    id = db.Column(db.Integer, primary_key=True)
    conversation_id = db.Column(db.Integer, db.ForeignKey("conversations.id"), nullable=False)
    content = db.Column(db.Text, nullable=False)
    scheduled_for = db.Column(db.DateTime, nullable=False)
    status = db.Column(db.String(30), default="scheduled")  # scheduled, sent, cancelled
    created_at = db.Column(db.DateTime, default=utcnow)

    conversation = db.relationship("Conversation", lazy="joined")

    def to_dict(self):
        conv_name = "Contact"
        if self.conversation:
            conv_name = self.conversation.group_name if self.conversation.is_group else (self.conversation.contact.name if self.conversation.contact else "Contact")
        return {
            "id": self.id,
            "conversation_id": self.conversation_id,
            "recipient_name": conv_name,
            "content": self.content,
            "scheduled_for": iso_dt(self.scheduled_for),
            "status": self.status,
            "created_at": iso_dt(self.created_at),
        }
