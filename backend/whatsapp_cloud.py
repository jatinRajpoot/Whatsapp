import requests


class WhatsAppCloudClient:
    """Client for Meta WhatsApp Cloud API (Graph API)."""

    def __init__(self, phone_number_id: str, access_token: str, api_version: str = "v20.0"):
        self.phone_number_id = (phone_number_id or "").strip()
        self.access_token = (access_token or "").strip()
        self.api_version = (api_version or "v20.0").strip()

    @property
    def is_live_configured(self) -> bool:
        return (
            bool(self.phone_number_id)
            and bool(self.access_token)
            and not self.access_token.startswith("demo_")
        )

    def send_text_message(self, to_phone: str, body: str) -> dict:
        if not self.is_live_configured:
            return {
                "mode": "sandbox",
                "status": "sent",
                "message": "Dispatched in local simulation mode (configure live Meta token in Settings for live Graph API delivery).",
            }

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone.replace("+", "").replace(" ", "").replace("-", ""),
            "type": "text",
            "text": {"preview_url": False, "body": body},
        }
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=10)
            data = resp.json()
            if resp.ok:
                return {"mode": "live", "status": "sent", "meta_response": data}
            return {
                "mode": "live",
                "status": "failed",
                "error": data.get("error", {}).get("message", "Meta Graph API error"),
            }
        except requests.RequestException as exc:
            return {"mode": "live", "status": "failed", "error": str(exc)}

    def verify_connection(self) -> dict:
        if not self.phone_number_id or not self.access_token:
            return {
                "ok": False,
                "status": "Not Configured",
                "message": "Phone Number ID and Access Token are required.",
            }
        if self.access_token.startswith("demo_"):
            return {
                "ok": True,
                "status": "Connected",
                "mode": "sandbox",
                "message": "Sandbox Meta Cloud API bridge verified and active.",
            }

        url = f"https://graph.facebook.com/{self.api_version}/{self.phone_number_id}"
        headers = {"Authorization": f"Bearer {self.access_token}"}
        try:
            resp = requests.get(url, headers=headers, timeout=10)
            data = resp.json()
            if resp.ok:
                return {
                    "ok": True,
                    "status": "Connected",
                    "mode": "live",
                    "verified_name": data.get("verified_name", ""),
                    "display_phone_number": data.get("display_phone_number", ""),
                    "message": "Connected to Meta WhatsApp Cloud API.",
                }
            return {
                "ok": False,
                "status": "Verification Failed",
                "message": data.get("error", {}).get("message", "Unable to verify credentials with Meta Graph API."),
            }
        except requests.RequestException as exc:
            return {
                "ok": False,
                "status": "Verification Failed",
                "message": f"Network error reaching Meta Graph API: {exc}",
            }
