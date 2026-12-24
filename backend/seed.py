from datetime import datetime, timedelta, timezone
import json
from werkzeug.security import generate_password_hash
from models import (
    ActivityLog,
    Automation,
    BroadcastList,
    Campaign,
    CampaignLog,
    Channel,
    Contact,
    Conversation,
    DailyMetric,
    IntegrationSettings,
    Message,
    ScheduledMessage,
    StatusUpdate,
    TeamMember,
    Template,
    UserAccount,
    db,
)


def seed_database():
    if Contact.query.first() is not None:
        return

    now = datetime.now(timezone.utc)

    # 0. Default Workspace Admin Account (password hashed with werkzeug)
    admin_user = UserAccount(
        name="Aarav Mehta",
        email="aarav.mehta@apexcommerce.io",
        phone="+14158904420",
        password_hash=generate_password_hash("DemoPass@2026"),
        role="Admin",
        whatsapp_connected=False,
        whatsapp_mode="demo",
        connected_phone="",
    )
    db.session.add(admin_user)

    # 1. Integration Settings (safe defaults, no real credentials exposed)
    settings = IntegrationSettings(
        business_name="Apex Commerce Solutions",
        profile_status="Official WhatsApp Business Account | Enterprise Support",
        profile_email="messaging@apexcommerce.io",
        phone_number_display="+1 (415) 890-4420",
        phone_number_id="108492736451092",
        waba_id="294810573920144",
        api_version="v20.0",
        webhook_url="http://localhost:5000/api/webhook/whatsapp",
        webhook_verify_token="apex_waba_verify_9482",
        access_token_secret="demo_sandbox_token_9482103489ab",
        connection_status="Connected",
        business_hours_enabled=True,
        business_hours_start="09:00",
        business_hours_end="18:00",
        away_message_enabled=True,
    )
    db.session.add(settings)

    # 2. Team Members (RBAC)
    team = [
        TeamMember(name="Aarav Mehta", email="aarav.mehta@apexcommerce.io", role="Admin", status="Active", avatar_color="#075E54", last_active=now - timedelta(minutes=2)),
        TeamMember(name="Elena Rostova", email="elena.rostova@apexcommerce.io", role="Manager", status="Active", avatar_color="#128C7E", last_active=now - timedelta(minutes=14)),
        TeamMember(name="Marcus Vance", email="marcus.vance@apexcommerce.io", role="Agent", status="Active", avatar_color="#1F7A8C", last_active=now - timedelta(minutes=6)),
        TeamMember(name="Priya Nair", email="priya.nair@apexcommerce.io", role="Agent", status="Active", avatar_color="#3D5A80", last_active=now - timedelta(hours=1)),
        TeamMember(name="Daniel Kim", email="daniel.kim@apexcommerce.io", role="Viewer", status="Active", avatar_color="#5C6B73", last_active=now - timedelta(hours=4)),
    ]
    db.session.add_all(team)

    # 3. Contacts
    contacts_data = [
        ("Sophia Chen", "+14155550101", "sophia.chen@northstar.io", "Northstar Retail", "VIP", ["VIP", "Enterprise", "Renewal Q4"], {"Account Tier": "Enterprise", "ARR": "$48,000", "Region": "North America"}, "#075E54", True, 1),
        ("Liam O'Connor", "+447700900123", "liam@kestrelcloud.co.uk", "Kestrel Cloud", "Enterprise", ["Onboarding", "API Integration"], {"Account Tier": "Growth", "Region": "EMEA"}, "#128C7E", True, 4),
        ("Nadia Al-Mansoor", "+971505550199", "nadia@crescentpay.ae", "Crescent Pay", "VIP", ["VIP", "Billing", "Priority"], {"Account Tier": "Enterprise", "Region": "MENA"}, "#2B6CB0", False, 18),
        ("Ethan Brooks", "+12125550144", "ebrooks@meridianlogistics.com", "Meridian Logistics", "Customers", ["Logistics", "Template Opt-In"], {"Order Volume": "12k/mo"}, "#4A5568", True, 2),
        ("Maya Lin", "+6591234567", "maya.lin@veritashealth.sg", "Veritas Health", "Support", ["Support", "Webhook Setup"], {"SLA": "4 Hours"}, "#2F855A", False, 45),
        ("Carlos Mendoza", "+525555550188", "cmendoza@solarisenergy.mx", "Solaris Energy", "Leads", ["Inbound Lead", "Demo Requested"], {"Lead Score": "92"}, "#9C4221", False, 120),
        ("Hannah Weber", "+4915123456789", "h.weber@kronosauto.de", "Kronos Automotive", "Enterprise", ["Enterprise", "DACH"], {"Account Tier": "Enterprise"}, "#553C9A", True, 7),
        ("Rohan Kapoor", "+919820155501", "rohan@finscale.in", "FinScale Technologies", "Customers", ["Fintech", "OTP Templates"], {"Monthly Volume": "85k"}, "#075E54", False, 90),
        ("Claire Dubois", "+33612345678", "claire@atelierlumiere.fr", "Atelier Lumiere", "Leads", ["E-Commerce", "Catalog"], {"Source": "Meta Ads"}, "#805AD5", False, 240),
        ("David Park", "+16505550177", "dpark@harborlabs.ai", "Harbor Labs", "Customers", ["AI Platform", "Active"], {"Plan": "Pro"}, "#2C7A7B", False, 300),
        ("Amara Okafor", "+2348035550142", "amara@paybridge.ng", "PayBridge Africa", "Support", ["Verification", "KYC"], {"Ticket": "#SUP-419"}, "#B7791F", False, 410),
        ("Lucas Silva", "+5511999990123", "lucas@novamarket.com.br", "Nova Market", "Customers", ["LATAM", "Broadcast"], {"Segment": "Retail"}, "#2B6CB0", False, 600),
    ]
    contacts = []
    for idx, (name, phone, email, company, segment, tags, custom_fields, color, online, mins_ago) in enumerate(contacts_data):
        c = Contact(
            name=name,
            phone=phone,
            email=email,
            company=company,
            segment=segment,
            tags_json=json.dumps(tags),
            custom_fields_json=json.dumps(custom_fields),
            avatar_color=color,
            is_online=online,
            last_seen=now - timedelta(minutes=mins_ago),
            notes=f"Primary messaging contact at {company}.",
        )
        db.session.add(c)
        contacts.append(c)
    db.session.flush()

    # 4. Conversations + Messages
    def add_msg(conv_id, sender_type, sender_name, content, mins_ago, status="read", msg_type="text", media_url="", media_name="", media_size="", audio_duration="", reply_to_id=None, reply_preview=None, interactive_data=None):
        m = Message(
            conversation_id=conv_id,
            sender_type=sender_type,
            sender_name=sender_name,
            content=content,
            msg_type=msg_type,
            media_url=media_url,
            media_name=media_name,
            media_size=media_size,
            audio_duration=audio_duration,
            status=status,
            reply_to_id=reply_to_id,
            reply_preview_json=json.dumps(reply_preview) if reply_preview else "",
            interactive_data_json=json.dumps(interactive_data) if interactive_data else "",
            created_at=now - timedelta(minutes=mins_ago),
        )
        db.session.add(m)
        db.session.flush()
        return m

    # Conv 1: Sophia Chen (Pinned, Favorite, Unread 2)
    conv1 = Conversation(
        contact_id=contacts[0].id,
        is_pinned=True,
        is_favorite=True,
        unread_count=2,
        assigned_to="Aarav Mehta",
        last_message_preview="Can we activate the Q4 automated renewal reminder flow today?",
        last_message_status="read",
        last_message_sender="contact",
        last_message_at=now - timedelta(minutes=3),
    )
    db.session.add(conv1)
    db.session.flush()

    m1 = add_msg(conv1.id, "contact", "Sophia Chen", "Hi team, we finalized our Q4 promotional calendar for Northstar Retail.", 1600)
    add_msg(conv1.id, "agent", "Aarav Mehta", "Great to hear, Sophia. Have your Meta message templates been approved yet?", 1590, status="read")
    add_msg(conv1.id, "contact", "Sophia Chen", "Yes, all three templates passed review this morning. Attaching the approved copy sheet.", 1580)
    add_msg(conv1.id, "contact", "Sophia Chen", "Northstar_Q4_Template_Schedule.pdf", 1579, msg_type="document", media_url="/api/sample-files/Northstar_Q4_Template_Schedule.pdf", media_name="Northstar_Q4_Template_Schedule.pdf", media_size="418 KB")
    add_msg(conv1.id, "agent", "Aarav Mehta", "Received and verified. I have linked your seasonal template to the VIP segment workflow.", 120, status="read", reply_to_id=m1.id, reply_preview={"sender": "Sophia Chen", "content": "Hi team, we finalized our Q4 promotional calendar for Northstar Retail."})
    add_msg(conv1.id, "contact", "Sophia Chen", "Also, our checkout abandonment rate dropped by 18% after enabling the 30-minute follow-up trigger.", 8)
    add_msg(conv1.id, "contact", "Sophia Chen", "Can we activate the Q4 automated renewal reminder flow today?", 3)

    # Conv 2: Liam O'Connor (Pinned, Online)
    conv2 = Conversation(
        contact_id=contacts[1].id,
        is_pinned=True,
        is_favorite=False,
        unread_count=0,
        assigned_to="Elena Rostova",
        last_message_preview="Webhook signature verification passed on production.",
        last_message_status="read",
        last_message_sender="agent",
        last_message_at=now - timedelta(minutes=12),
    )
    db.session.add(conv2)
    db.session.flush()
    add_msg(conv2.id, "contact", "Liam O'Connor", "Hello, we updated our callback URL for Kestrel Cloud webhooks.", 240)
    add_msg(conv2.id, "automation", "Automation: Support Triage", "Thank you for contacting Apex Commerce Support. Please select a support topic below.", 239, status="read", msg_type="interactive", interactive_data={
        "type": "buttons",
        "header": "Technical Support Routing",
        "body": "Thank you for contacting Apex Commerce Support. Please select a support topic below.",
        "footer": "Automated Assistant",
        "buttons": [{"id": "btn_webhook", "title": "Webhook & API"}, {"id": "btn_billing", "title": "Billing Inquiry"}, {"id": "btn_agent", "title": "Speak to Engineer"}],
    })
    add_msg(conv2.id, "contact", "Liam O'Connor", "Webhook & API", 238)
    add_msg(conv2.id, "agent", "Elena Rostova", "Webhook signature verification passed on production.", 12, status="read")

    # Conv 3: Nadia Al-Mansoor (Favorite, Unread 1)
    conv3 = Conversation(
        contact_id=contacts[2].id,
        is_pinned=False,
        is_favorite=True,
        unread_count=1,
        assigned_to="Marcus Vance",
        last_message_preview="Please share the updated API rate limit quota for our MENA cluster.",
        last_message_status="delivered",
        last_message_sender="contact",
        last_message_at=now - timedelta(minutes=26),
    )
    db.session.add(conv3)
    db.session.flush()
    add_msg(conv3.id, "agent", "Marcus Vance", "Hi Nadia, your Crescent Pay throughput upgrade to 250 MPS is now live.", 310, status="read")
    add_msg(conv3.id, "contact", "Nadia Al-Mansoor", "Please share the updated API rate limit quota for our MENA cluster.", 26)

    # Conv 4: Ethan Brooks (Voice message & image)
    conv4 = Conversation(
        contact_id=contacts[3].id,
        is_pinned=False,
        is_favorite=False,
        unread_count=0,
        assigned_to="Priya Nair",
        last_message_preview="Dispatched 1,420 shipment tracking alerts with 99.4% delivery.",
        last_message_status="delivered",
        last_message_sender="agent",
        last_message_at=now - timedelta(minutes=42),
    )
    db.session.add(conv4)
    db.session.flush()
    add_msg(conv4.id, "contact", "Ethan Brooks", "Voice note from dispatch operations", 95, msg_type="audio", audio_duration="0:24")
    add_msg(conv4.id, "agent", "Priya Nair", "Dispatched 1,420 shipment tracking alerts with 99.4% delivery.", 42, status="delivered")

    # Conv 5: Maya Lin (Unread 3)
    conv5 = Conversation(
        contact_id=contacts[4].id,
        is_pinned=False,
        is_favorite=False,
        unread_count=3,
        assigned_to="Elena Rostova",
        last_message_preview="We need appointment confirmation reminders 24h before consultation.",
        last_message_status="read",
        last_message_sender="contact",
        last_message_at=now - timedelta(hours=2),
    )
    db.session.add(conv5)
    db.session.flush()
    add_msg(conv5.id, "contact", "Maya Lin", "Hi, can we configure dynamic patient appointment slots in list messages?", 135)
    add_msg(conv5.id, "contact", "Maya Lin", "Specifically for our Singapore clinic branches.", 130)
    add_msg(conv5.id, "contact", "Maya Lin", "We need appointment confirmation reminders 24h before consultation.", 120)

    # Conv 6: Carlos Mendoza (Lead)
    conv6 = Conversation(
        contact_id=contacts[5].id,
        is_pinned=False,
        is_favorite=False,
        unread_count=0,
        assigned_to="Aarav Mehta",
        last_message_preview="Your product walkthrough is scheduled for Thursday at 10:00 AM.",
        last_message_status="sent",
        last_message_sender="agent",
        last_message_at=now - timedelta(hours=3),
    )
    db.session.add(conv6)
    db.session.flush()
    add_msg(conv6.id, "contact", "Carlos Mendoza", "Hello, I would like pricing details for 50,000 monthly conversations.", 200)
    add_msg(conv6.id, "agent", "Aarav Mehta", "Your product walkthrough is scheduled for Thursday at 10:00 AM.", 180, status="sent")

    # Conv 7: Hannah Weber (Favorite)
    conv7 = Conversation(
        contact_id=contacts[6].id,
        is_pinned=False,
        is_favorite=True,
        unread_count=0,
        assigned_to="Marcus Vance",
        last_message_preview="Danke! The German localization templates look clean.",
        last_message_status="read",
        last_message_sender="contact",
        last_message_at=now - timedelta(hours=5),
    )
    db.session.add(conv7)
    db.session.flush()
    add_msg(conv7.id, "agent", "Marcus Vance", "Good afternoon Hannah, your DE service reminder templates are live.", 340, status="read")
    add_msg(conv7.id, "contact", "Hannah Weber", "Danke! The German localization templates look clean.", 300)

    # Conv 8: Rohan Kapoor
    conv8 = Conversation(
        contact_id=contacts[7].id,
        is_pinned=False,
        is_favorite=False,
        unread_count=0,
        assigned_to="Priya Nair",
        last_message_preview="Authentication OTP delivery latency is averaging 1.2 seconds.",
        last_message_status="read",
        last_message_sender="agent",
        last_message_at=now - timedelta(days=1, hours=2),
    )
    db.session.add(conv8)
    db.session.flush()
    add_msg(conv8.id, "contact", "Rohan Kapoor", "Could you share yesterday's OTP template delivery benchmark?", 1600)
    add_msg(conv8.id, "agent", "Priya Nair", "Authentication OTP delivery latency is averaging 1.2 seconds.", 1560, status="read")

    # Conv 9: Group 1 - Enterprise Onboarding Squad
    group1 = Conversation(
        is_group=True,
        group_name="Enterprise Onboarding Squad",
        group_description="Dedicated rollout coordination for Q4 enterprise WhatsApp Cloud API accounts.",
        group_members_json=json.dumps([contacts[0].id, contacts[1].id, contacts[6].id]),
        is_pinned=False,
        is_favorite=True,
        unread_count=1,
        assigned_to="Aarav Mehta",
        last_message_preview="Liam O'Connor: Sandbox stress tests hit 180 req/s cleanly.",
        last_message_status="read",
        last_message_sender="contact",
        last_message_at=now - timedelta(minutes=55),
    )
    db.session.add(group1)
    db.session.flush()
    add_msg(group1.id, "agent", "Aarav Mehta", "Welcome to the Q4 onboarding coordination group. Please post webhook test results here.", 420, status="read")
    add_msg(group1.id, "contact", "Sophia Chen", "Northstar Retail production number verified by Meta.", 180)
    add_msg(group1.id, "contact", "Liam O'Connor", "Sandbox stress tests hit 180 req/s cleanly.", 55)

    # Conv 10: Group 2 - Meta Template Compliance
    group2 = Conversation(
        is_group=True,
        group_name="Template Compliance & QA",
        group_description="Internal and partner review channel for WhatsApp template approvals.",
        group_members_json=json.dumps([contacts[2].id, contacts[4].id, contacts[7].id]),
        is_pinned=False,
        is_favorite=False,
        unread_count=0,
        assigned_to="Elena Rostova",
        last_message_preview="All utility templates updated to Meta v20 guidelines.",
        last_message_status="read",
        last_message_sender="agent",
        last_message_at=now - timedelta(days=1, hours=5),
    )
    db.session.add(group2)
    db.session.flush()
    add_msg(group2.id, "agent", "Elena Rostova", "All utility templates updated to Meta v20 guidelines.", 1740, status="read")

    # 5. Broadcast Lists
    broadcasts = [
        BroadcastList(
            name="VIP Enterprise Stakeholders",
            description="High-priority product updates and SLA notices for enterprise accounts.",
            contact_ids_json=json.dumps([contacts[0].id, contacts[1].id, contacts[2].id, contacts[6].id]),
            total_sent=48,
            last_sent_at=now - timedelta(days=2),
        ),
        BroadcastList(
            name="Active E-Commerce Merchants",
            description="Holiday campaign readiness and template optimization bulletins.",
            contact_ids_json=json.dumps([contacts[3].id, contacts[7].id, contacts[8].id, contacts[11].id]),
            total_sent=124,
            last_sent_at=now - timedelta(days=5),
        ),
        BroadcastList(
            name="New Inbound Demo Leads",
            description="Weekly onboarding webinar invitations and pricing guides.",
            contact_ids_json=json.dumps([contacts[5].id, contacts[8].id, contacts[9].id]),
            total_sent=19,
            last_sent_at=now - timedelta(days=1),
        ),
    ]
    db.session.add_all(broadcasts)

    # 6. Templates
    templates = [
        Template(
            name="order_confirmation_v2",
            category="UTILITY",
            language="en_US",
            header_type="TEXT",
            header_text="Order Confirmed - #{{1}}",
            body_text="Hello {{1}}, thank you for your order with Apex Commerce. Your order #{{2}} has been confirmed and is scheduled for dispatch on {{3}}.",
            footer_text="Apex Commerce Automated Updates",
            buttons_json=json.dumps([{"type": "QUICK_REPLY", "text": "Track Shipment"}, {"type": "QUICK_REPLY", "text": "Contact Support"}]),
            sample_values_json=json.dumps(["Sophia", "ORD-88421", "December 5, 2026"]),
            status="APPROVED",
            usage_count=1842,
        ),
        Template(
            name="enterprise_q4_renewal",
            category="MARKETING",
            language="en_US",
            header_type="TEXT",
            header_text="Annual Plan Renewal Notice",
            body_text="Hi {{1}}, your {{2}} workspace plan renews on {{3}}. Lock in your current enterprise messaging tier before the billing cycle closes.",
            footer_text="Reply STOP to opt out of promotional notices",
            buttons_json=json.dumps([{"type": "URL", "text": "Review Renewal"}, {"type": "QUICK_REPLY", "text": "Speak with Account Manager"}]),
            sample_values_json=json.dumps(["Liam", "Enterprise Pro", "December 20, 2026"]),
            status="APPROVED",
            usage_count=412,
        ),
        Template(
            name="account_verification_otp",
            category="AUTHENTICATION",
            language="en_US",
            header_type="NONE",
            header_text="",
            body_text="Your verification code is {{1}}. This code expires in {{2}} minutes. Do not share this code with anyone.",
            footer_text="Security Verification",
            buttons_json=json.dumps([{"type": "COPY_CODE", "text": "Copy Code"}]),
            sample_values_json=json.dumps(["492817", "10"]),
            status="APPROVED",
            usage_count=6290,
        ),
        Template(
            name="invoice_payment_reminder",
            category="UTILITY",
            language="en_US",
            header_type="DOCUMENT",
            header_text="Invoice Statement",
            body_text="Dear {{1}}, invoice #{{2}} for {{3}} is due on {{4}}. Please use the payment link below to settle your balance.",
            footer_text="Apex Billing Department",
            buttons_json=json.dumps([{"type": "URL", "text": "Pay Invoice"}]),
            sample_values_json=json.dumps(["Nadia", "INV-2026-904", "$2,400.00", "December 10, 2026"]),
            status="APPROVED",
            usage_count=735,
        ),
        Template(
            name="support_ticket_resolved",
            category="UTILITY",
            language="en_US",
            header_type="NONE",
            header_text="",
            body_text="Hello {{1}}, your support ticket #{{2}} regarding {{3}} has been marked resolved. Let us know if you need any further assistance.",
            footer_text="Customer Success Team",
            buttons_json=json.dumps([{"type": "QUICK_REPLY", "text": "Reopen Ticket"}, {"type": "QUICK_REPLY", "text": "Confirm Resolved"}]),
            sample_values_json=json.dumps(["Maya", "SUP-419", "Webhook Configuration"]),
            status="PENDING",
            usage_count=0,
        ),
        Template(
            name="product_webinar_invite",
            category="MARKETING",
            language="en_US",
            header_type="IMAGE",
            header_text="WhatsApp Automation Summit",
            body_text="Hi {{1}}, join our live technical session on {{2}} to learn how high-volume teams automate customer journeys on WhatsApp Cloud API.",
            footer_text="Seats are limited",
            buttons_json=json.dumps([{"type": "QUICK_REPLY", "text": "Reserve Seat"}, {"type": "QUICK_REPLY", "text": "Not Interested"}]),
            sample_values_json=json.dumps(["Carlos", "December 12 at 11:00 AM EST"]),
            status="APPROVED",
            usage_count=520,
        ),
    ]
    db.session.add_all(templates)
    db.session.flush()

    # 7. Automations (Visual Workflow Graphs)
    automations = [
        Automation(
            name="Welcome Message Flow",
            description="Greets new contacts and presents an interactive quick-reply menu to route inquiries.",
            category="welcome",
            is_active=True,
            is_published=True,
            trigger_type="welcome",
            trigger_keywords_json=json.dumps(["hi", "hello", "start", "menu"]),
            nodes_json=json.dumps([
                {"id": "n1", "type": "trigger", "label": "Incoming Greeting", "x": 60, "y": 140, "data": {"trigger": "welcome", "keywords": "hi, hello, start, menu"}},
                {"id": "n2", "type": "message", "label": "Welcome Greeting", "x": 340, "y": 80, "data": {"text": "Hello {{name}}, welcome to Apex Commerce Solutions. How can our team assist you today?"}},
                {"id": "n3", "type": "interactive_buttons", "label": "Quick Routing Buttons", "x": 640, "y": 140, "data": {"header": "Select Department", "body": "Choose one of the options below to get routed immediately:", "footer": "24/7 Automated Concierge", "buttons": [{"id": "opt_sales", "title": "Sales & Pricing"}, {"id": "opt_support", "title": "Technical Support"}, {"id": "opt_order", "title": "Order Status"}]}},
                {"id": "n4", "type": "tag_contact", "label": "Tag Engaged Lead", "x": 940, "y": 140, "data": {"tag": "Welcomed"}},
            ]),
            edges_json=json.dumps([
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
                {"id": "e3", "source": "n3", "target": "n4"},
            ]),
            executions_count=1284,
            success_count=1271,
        ),
        Automation(
            name="Pricing & Demo Keyword Auto-Reply",
            description="Detects pricing, quote, or demo keywords and sends structured plan tiers with a follow-up delay.",
            category="keyword",
            is_active=True,
            is_published=True,
            trigger_type="keyword",
            trigger_keywords_json=json.dumps(["pricing", "price", "quote", "demo", "plans"]),
            nodes_json=json.dumps([
                {"id": "n1", "type": "trigger", "label": "Keyword Match: Pricing", "x": 60, "y": 140, "data": {"trigger": "keyword", "keywords": "pricing, price, quote, demo, plans"}},
                {"id": "n2", "type": "condition", "label": "Check Enterprise Keyword", "x": 330, "y": 140, "data": {"contains": "enterprise"}},
                {"id": "n3", "type": "message", "label": "Enterprise Response", "x": 620, "y": 60, "data": {"text": "Hi {{name}}, our Enterprise plan includes dedicated WABA throughput, custom SLAs, and SSO. A solutions engineer will reach out shortly."}},
                {"id": "n4", "type": "interactive_list", "label": "Standard Plan Menu", "x": 620, "y": 230, "data": {"header": "Plan Overview", "body": "Hi {{name}}, explore our standard automation tiers below:", "footer": "Apex Commerce Pricing", "button_label": "View Plans", "sections": [{"title": "Monthly Plans", "rows": [{"id": "plan_starter", "title": "Growth - $99/mo", "description": "Up to 10,000 conversations"}, {"id": "plan_scale", "title": "Scale - $249/mo", "description": "Unlimited workflows & 5 agents"}]}]}},
                {"id": "n5", "type": "delay", "label": "Wait 15 Minutes", "x": 920, "y": 140, "data": {"duration": 15, "unit": "minutes"}},
            ]),
            edges_json=json.dumps([
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3", "condition": "true", "label": "True"},
                {"id": "e3", "source": "n2", "target": "n4", "condition": "false", "label": "False"},
                {"id": "e4", "source": "n3", "target": "n5"},
                {"id": "e5", "source": "n4", "target": "n5"},
            ]),
            executions_count=642,
            success_count=635,
        ),
        Automation(
            name="Customer Support Triage",
            description="Categorizes incoming support tickets and collects issue metadata before agent handoff.",
            category="support",
            is_active=True,
            is_published=True,
            trigger_type="keyword",
            trigger_keywords_json=json.dumps(["help", "support", "issue", "bug", "error", "ticket"]),
            nodes_json=json.dumps([
                {"id": "n1", "type": "trigger", "label": "Support Keyword Trigger", "x": 70, "y": 130, "data": {"trigger": "keyword", "keywords": "help, support, issue, bug, error, ticket"}},
                {"id": "n2", "type": "interactive_buttons", "label": "Issue Category Buttons", "x": 370, "y": 130, "data": {"header": "Support Desk", "body": "Hi {{name}}, please select the category that best describes your issue:", "footer": "Average agent response: 4 mins", "buttons": [{"id": "sup_api", "title": "API & Webhooks"}, {"id": "sup_bill", "title": "Billing & Invoices"}, {"id": "sup_acct", "title": "Account Access"}]}},
                {"id": "n3", "type": "tag_contact", "label": "Tag Needs Support", "x": 700, "y": 130, "data": {"tag": "Support-Active"}},
            ]),
            edges_json=json.dumps([
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
            ]),
            executions_count=918,
            success_count=904,
        ),
        Automation(
            name="After-Hours Away Message",
            description="Automatically replies outside 09:00-18:00 business hours with expected SLA.",
            category="away",
            is_active=True,
            is_published=True,
            trigger_type="away",
            trigger_keywords_json=json.dumps(["afterhours", "urgent", "overnight"]),
            nodes_json=json.dumps([
                {"id": "n1", "type": "trigger", "label": "Outside Business Hours", "x": 80, "y": 130, "data": {"trigger": "away", "keywords": "afterhours, urgent, overnight"}},
                {"id": "n2", "type": "message", "label": "Away Notice", "x": 380, "y": 130, "data": {"text": "Thank you for messaging Apex Commerce, {{name}}. Our support desk operates 09:00 to 18:00. Your message is queued and an agent will respond first thing in the morning."}},
            ]),
            edges_json=json.dumps([
                {"id": "e1", "source": "n1", "target": "n2"},
            ]),
            executions_count=405,
            success_count=405,
        ),
        Automation(
            name="Post-Purchase Follow-Up",
            description="Delivers onboarding resources 24 hours after an order or subscription confirmation.",
            category="follow_up",
            is_active=True,
            is_published=True,
            trigger_type="keyword",
            trigger_keywords_json=json.dumps(["order", "tracking", "shipment"]),
            nodes_json=json.dumps([
                {"id": "n1", "type": "trigger", "label": "Order Query Trigger", "x": 70, "y": 130, "data": {"trigger": "keyword", "keywords": "order, tracking, shipment"}},
                {"id": "n2", "type": "delay", "label": "Wait 5 Seconds", "x": 350, "y": 130, "data": {"duration": 5, "unit": "seconds"}},
                {"id": "n3", "type": "message", "label": "Tracking Instructions", "x": 650, "y": 130, "data": {"text": "Hi {{name}}, please reply with your Order ID (for example ORD-88421) and I will fetch your real-time carrier tracking status."}},
            ]),
            edges_json=json.dumps([
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
            ]),
            executions_count=519,
            success_count=511,
        ),
        Automation(
            name="VIP Renewal Reminder Sequence",
            description="Conditional renewal workflow for Enterprise segment accounts.",
            category="conditional",
            is_active=False,
            is_published=True,
            trigger_type="conditional",
            trigger_keywords_json=json.dumps(["renew", "renewal", "contract"]),
            nodes_json=json.dumps([
                {"id": "n1", "type": "trigger", "label": "Renewal Keyword", "x": 70, "y": 130, "data": {"trigger": "conditional", "keywords": "renew, renewal, contract"}},
                {"id": "n2", "type": "message", "label": "Assign Account Executive", "x": 380, "y": 130, "data": {"text": "Hello {{name}}, we have notified your dedicated account manager regarding your contract renewal request."}},
            ]),
            edges_json=json.dumps([
                {"id": "e1", "source": "n1", "target": "n2"},
            ]),
            executions_count=84,
            success_count=82,
        ),
    ]
    db.session.add_all(automations)

    # 8. Campaigns + Logs
    campaigns = [
        Campaign(name="Q4 Enterprise Renewal Notice", template_id=templates[1].id, target_type="segment", target_value="VIP", total_recipients=420, sent_count=420, delivered_count=412, read_count=368, failed_count=8, status="Completed", created_at=now - timedelta(days=2)),
        Campaign(name="December Product Webinar Invite", template_id=templates[5].id, target_type="segment", target_value="Leads", total_recipients=850, sent_count=850, delivered_count=834, read_count=612, failed_count=16, status="Completed", created_at=now - timedelta(days=5)),
        Campaign(name="Holiday Dispatch SLA Update", template_id=templates[0].id, target_type="segment", target_value="Customers", total_recipients=1240, sent_count=1240, delivered_count=1218, read_count=1089, failed_count=22, status="Completed", created_at=now - timedelta(days=8)),
        Campaign(name="Monthly Invoice Reminder Batch", template_id=templates[3].id, target_type="segment", target_value="Enterprise", total_recipients=180, sent_count=180, delivered_count=177, read_count=151, failed_count=3, status="Running", created_at=now - timedelta(hours=3)),
        Campaign(name="Year-End Security Audit Notice", template_id=templates[2].id, target_type="segment", target_value="All Contacts", total_recipients=310, sent_count=0, delivered_count=0, read_count=0, failed_count=0, status="Scheduled", scheduled_at=now + timedelta(days=2), created_at=now - timedelta(hours=1)),
    ]
    db.session.add_all(campaigns)
    db.session.flush()

    for idx, c in enumerate(contacts[:8]):
        st = "read" if idx < 5 else ("delivered" if idx < 7 else "failed")
        err = "131026: Message undeliverable - recipient number inactive" if st == "failed" else ""
        db.session.add(CampaignLog(campaign_id=campaigns[0].id, contact_id=c.id, contact_name=c.name, phone=c.phone, status=st, error_message=err, sent_at=now - timedelta(days=2)))

    # 9. Daily Metrics (14 days)
    base_metrics = [
        (820, 410, 804, 680, 290, 16, 310),
        (910, 445, 895, 742, 315, 15, 342),
        (780, 390, 766, 638, 270, 14, 298),
        (1040, 512, 1021, 860, 385, 19, 412),
        (1190, 580, 1170, 995, 420, 20, 465),
        (950, 470, 932, 790, 340, 18, 378),
        (1120, 540, 1098, 920, 398, 22, 430),
        (1280, 610, 1261, 1075, 462, 19, 510),
        (1340, 650, 1318, 1120, 490, 22, 535),
        (1210, 590, 1192, 1010, 441, 18, 480),
        (1410, 685, 1388, 1185, 512, 22, 560),
        (1490, 720, 1466, 1255, 548, 24, 595),
        (1360, 660, 1340, 1142, 496, 20, 542),
        (1580, 745, 1554, 1330, 578, 26, 624),
    ]
    for i, (sent, recv, deliv, read, repl, fail, auto_trig) in enumerate(base_metrics):
        day = now - timedelta(days=13 - i)
        db.session.add(DailyMetric(
            date_label=day.strftime("%b %d"),
            date_iso=day.strftime("%Y-%m-%d"),
            messages_sent=sent,
            messages_received=recv,
            delivered=deliv,
            read=read,
            replied=repl,
            failed=fail,
            automation_triggered=auto_trig,
        ))

    # 10. Activity Logs
    activities = [
        ("automation", "Workflow triggered: Welcome Message Flow", "Sent interactive department selector to Sophia Chen.", "success", 4),
        ("campaign", "Campaign batch executing: Monthly Invoice Reminder Batch", "177 of 180 messages delivered via Meta Cloud API.", "info", 18),
        ("webhook", "Meta Webhook verified", "Incoming delivery receipts processed for Phone ID 108492736451092.", "success", 35),
        ("automation", "Keyword auto-reply executed", "Matched keyword 'pricing' from Carlos Mendoza.", "success", 92),
        ("campaign", "Delivery warning on Q4 Enterprise Renewal Notice", "8 messages failed due to unverified recipient numbers.", "warning", 240),
        ("template", "Template approved by Meta", "Template 'enterprise_q4_renewal' passed compliance review.", "success", 480),
    ]
    for etype, title, desc, st, mins in activities:
        db.session.add(ActivityLog(event_type=etype, title=title, description=desc, status=st, created_at=now - timedelta(minutes=mins)))

    # 11. Status Updates
    statuses = [
        StatusUpdate(author_name="Apex Commerce Solutions", author_color="#075E54", caption="Q4 Enterprise SLA: 99.95% WhatsApp Cloud API uptime across all clusters.", bg_color="#075E54", views_count=142, created_at=now - timedelta(hours=1)),
        StatusUpdate(author_name="Sophia Chen", author_color="#128C7E", caption="Northstar Retail holiday automated checkout reminders are now live.", bg_color="#128C7E", views_count=38, created_at=now - timedelta(hours=3)),
        StatusUpdate(author_name="Liam O'Connor", author_color="#1F7A8C", caption="Kestrel Cloud webhook v20 migration completed smoothly.", bg_color="#1F7A8C", views_count=24, created_at=now - timedelta(hours=5)),
    ]
    db.session.add_all(statuses)

    # 12. WhatsApp Channels
    channels = [
        Channel(name="Apex Commerce Product Updates", description="Official release notes, Meta Cloud API changes, and template compliance tips.", followers_count=4820, verified=True, last_post="v20.0 Interactive List Message builder is now available in Automation Studio."),
        Channel(name="Enterprise Messaging Reliability", description="Real-time throughput, webhook latency, and carrier delivery advisories.", followers_count=1940, verified=True, last_post="All US, EU, and APAC Graph API gateways operating at nominal latency."),
        Channel(name="Retail Automation Playbooks", description="Weekly conversion benchmarks and cart recovery message blueprints.", followers_count=3150, verified=False, last_post="30-minute abandoned cart reminder sequence benchmark: 24.8% recovery rate."),
    ]
    db.session.add_all(channels)

    # 13. Scheduled Messages
    sched_msgs = [
        ScheduledMessage(conversation_id=conv1.id, content="Reminder: Your Q4 Enterprise renewal review call begins in 30 minutes.", scheduled_for=now + timedelta(hours=4), status="scheduled"),
        ScheduledMessage(conversation_id=conv3.id, content="Sharing your updated MENA throughput allocation certificate.", scheduled_for=now + timedelta(days=1), status="scheduled"),
    ]
    db.session.add_all(sched_msgs)

    # Mark conv8 as archived for Archived Chats demonstration
    conv8.is_archived = True

    db.session.commit()
