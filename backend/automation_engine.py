from datetime import datetime, timezone
import json
from models import ActivityLog, Automation, Contact, Conversation, IntegrationSettings, Message, db
from whatsapp_cloud import WhatsAppCloudClient


def _find_next_nodes(node_id: str, edges: list, branch: str | None = None) -> list[str]:
    targets = []
    for edge in edges:
        if edge.get("source") == node_id:
            edge_branch = edge.get("condition")
            if branch is None or edge_branch is None or edge_branch == branch:
                targets.append(edge.get("target"))
    return targets


def _matches_trigger(automation: Automation, message_text: str, is_new_conversation: bool) -> bool:
    if not automation.is_active or not automation.is_published:
        return False

    text_lower = (message_text or "").strip().lower()
    keywords = [k.lower() for k in json.loads(automation.trigger_keywords_json or "[]") if k]
    trigger_type = automation.trigger_type

    if trigger_type == "welcome":
        return is_new_conversation or any(k in text_lower for k in keywords)
    if trigger_type in ("keyword", "auto_reply", "support", "conditional"):
        return any(k in text_lower for k in keywords)
    if trigger_type == "all_messages":
        return True
    if trigger_type == "away":
        return any(k in text_lower for k in keywords)
    return False


def execute_automations_for_message(conversation: Conversation, contact: Contact | None, incoming_text: str, is_new_conversation: bool = False) -> list[Message]:
    """Evaluate active workflows against an incoming customer message and generate automated responses."""
    automations = Automation.query.filter_by(is_active=True, is_published=True).order_by(Automation.id.asc()).all()
    created_messages: list[Message] = []

    for auto in automations:
        if not _matches_trigger(auto, incoming_text, is_new_conversation):
            continue

        nodes = json.loads(auto.nodes_json or "[]")
        edges = json.loads(auto.edges_json or "[]")
        node_map = {n.get("id"): n for n in nodes}

        trigger_nodes = [n for n in nodes if n.get("type") == "trigger"]
        if not trigger_nodes:
            continue

        queue = list(_find_next_nodes(trigger_nodes[0]["id"], edges))
        visited = set()
        steps_executed = 0

        while queue and steps_executed < 12:
            current_id = queue.pop(0)
            if current_id in visited or current_id not in node_map:
                continue
            visited.add(current_id)
            steps_executed += 1

            node = node_map[current_id]
            ntype = node.get("type")
            data = node.get("data", {})

            if ntype == "message":
                body = data.get("text", "").replace("{{name}}", contact.name if contact else "there")
                if body:
                    msg = Message(
                        conversation_id=conversation.id,
                        sender_type="automation",
                        sender_name=f"Automation: {auto.name}",
                        content=body,
                        msg_type="text",
                        status="delivered",
                    )
                    db.session.add(msg)
                    db.session.flush()
                    created_messages.append(msg)
                queue.extend(_find_next_nodes(current_id, edges))

            elif ntype == "interactive_buttons":
                buttons = data.get("buttons", [])
                body = data.get("body", "Please choose an option below:")
                interactive_payload = {
                    "type": "buttons",
                    "header": data.get("header", ""),
                    "body": body.replace("{{name}}", contact.name if contact else "there"),
                    "footer": data.get("footer", ""),
                    "buttons": buttons,
                }
                msg = Message(
                    conversation_id=conversation.id,
                    sender_type="automation",
                    sender_name=f"Automation: {auto.name}",
                    content=interactive_payload["body"],
                    msg_type="interactive",
                    status="delivered",
                    interactive_data_json=json.dumps(interactive_payload),
                )
                db.session.add(msg)
                db.session.flush()
                created_messages.append(msg)
                queue.extend(_find_next_nodes(current_id, edges))

            elif ntype == "interactive_list":
                interactive_payload = {
                    "type": "list",
                    "header": data.get("header", ""),
                    "body": data.get("body", "Select an item from the menu:"),
                    "footer": data.get("footer", ""),
                    "button_label": data.get("button_label", "View Options"),
                    "sections": data.get("sections", []),
                }
                msg = Message(
                    conversation_id=conversation.id,
                    sender_type="automation",
                    sender_name=f"Automation: {auto.name}",
                    content=interactive_payload["body"],
                    msg_type="interactive",
                    status="delivered",
                    interactive_data_json=json.dumps(interactive_payload),
                )
                db.session.add(msg)
                db.session.flush()
                created_messages.append(msg)
                queue.extend(_find_next_nodes(current_id, edges))

            elif ntype == "condition":
                keyword = (data.get("contains") or "").lower()
                matched = keyword in (incoming_text or "").lower() if keyword else True
                branch = "true" if matched else "false"
                next_ids = _find_next_nodes(current_id, edges, branch=branch)
                if not next_ids:
                    next_ids = _find_next_nodes(current_id, edges)
                queue.extend(next_ids)

            elif ntype == "tag_contact":
                tag = data.get("tag", "").strip()
                if contact and tag:
                    tags = json.loads(contact.tags_json or "[]")
                    if tag not in tags:
                        tags.append(tag)
                        contact.tags_json = json.dumps(tags)
                queue.extend(_find_next_nodes(current_id, edges))

            elif ntype == "delay":
                # In live simulation we proceed immediately after recording the step.
                queue.extend(_find_next_nodes(current_id, edges))

        if created_messages:
            # Dispatch created responses through live Meta Cloud API if configured
            settings = IntegrationSettings.query.first()
            if settings and contact and contact.phone:
                client = WhatsAppCloudClient(settings.phone_number_id, settings.access_token_secret, settings.api_version)
                if client.is_live_configured:
                    for am in created_messages:
                        if am.msg_type == "interactive" and am.interactive_data_json:
                            res = client.send_interactive_message(contact.phone, json.loads(am.interactive_data_json))
                        else:
                            res = client.send_text_message(contact.phone, am.content)
                        am.status = res.get("status", "sent")
                        am.wa_message_id = res.get("wamid", "")

            auto.executions_count = (auto.executions_count or 0) + 1
            auto.success_count = (auto.success_count or 0) + 1
            auto.updated_at = datetime.now(timezone.utc)

            last_msg = created_messages[-1]
            conversation.last_message_preview = last_msg.content[:90]
            conversation.last_message_status = last_msg.status
            conversation.last_message_sender = "agent"
            conversation.last_message_at = last_msg.created_at

            log = ActivityLog(
                event_type="automation",
                title=f"Workflow triggered: {auto.name}",
                description=f"Sent {len(created_messages)} automated response(s) to {conversation.display_name if hasattr(conversation, 'display_name') else (contact.name if contact else 'Contact')}.",
                status="success",
            )
            db.session.add(log)
            break

    db.session.commit()
    return created_messages
