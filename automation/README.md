# Clipora automations (n8n)

Two ready-made [n8n](https://n8n.io) workflows. They run on our own n8n server
(https://clipora-n8n.onrender.com, self-hosted v1.123.5), **not** inside the Clipora app.

| File | What it does |
|---|---|
| `contact-alert.json` | When someone sends the Contact form on the website, you get a WhatsApp message with their name, email, subject and message. |
| `whatsapp-assistant.json` | Answers WhatsApp messages sent to our number with Gemini AI. If the person types **human**, their message is forwarded to you and they are told the team will reply. |

WhatsApp messages are sent and received through **WAHA** (WhatsApp HTTP API), self-hosted, session `default`.
Both workflows are light (Webhook, IF, Edit Fields and HTTP Request nodes only: no AI Agent, LangChain or Code nodes),
so they fit n8n on Render's free 512 MB plan.

---

## 1. Set the environment variables in n8n

The workflows read their settings from n8n's environment variables, so no keys are stored inside the workflows.

1. Open the Render dashboard → the **n8n** service → **Environment**.
2. Add these variables, then **Save, rebuild and deploy** (n8n restarts):

| Variable | Example | What it is |
|---|---|---|
| `WAHA_URL` | `https://clipora-waha.onrender.com` | Address of your WAHA server (no `/api` at the end). |
| `WAHA_API_KEY` | *(long random text)* | The same value as `WAHA_API_KEY` on the WAHA server. |
| `ADMIN_WHATSAPP` | `923001234567@c.us` | **Your** WhatsApp number in WAHA chat ID format: country code + number, no `+`, no leading `0`, then `@c.us`. Alerts go here. |
| `GEMINI_API_KEY` | *(from Google AI Studio)* | Free key from https://aistudio.google.com/apikey. |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Gemini model name (if empty, `gemini-3.1-flash-lite` is used). Use a current model listed in Google AI Studio; a retired name makes Gemini answer 404 and the sender gets the fallback message. |
| `CLIPORA_WEBHOOK_SECRET` | *(long random text)* | Must be **exactly the same** as `N8N_WEBHOOK_SECRET` on the Clipora backend (Render). |
| `N8N_BLOCK_ENV_ACCESS_IN_NODE` | `false` | Lets workflows read the variables above with `{{ $env.NAME }}`. (`false` is already the default in n8n 1.x; setting it makes sure.) |

> Never paste real keys into the workflow files or commit them to GitHub. They belong only in Render's Environment settings.

## 2. Import the workflows

Do this once for each file (`contact-alert.json` and `whatsapp-assistant.json`):

1. Download the file from this folder to your computer.
2. Open https://clipora-n8n.onrender.com and log in. (On the free plan the first load can take about a minute while it wakes up.)
3. Click **Create workflow** (or **+** → **Workflow**).
4. Click the **⋯** menu at the top right → **Import from File…** and choose the `.json` file.
5. Click **Save**.

The workflows need no n8n credentials: the keys come from the environment variables in step 1.

## 3. Activate the workflows

A workflow only listens on its **production** address when it is active.

1. Open the workflow.
2. Turn on the **Active** switch at the top right (confirm if n8n asks).

The production addresses are:

- Contact alert: `https://clipora-n8n.onrender.com/webhook/clipora-contact`
- WhatsApp assistant: `https://clipora-n8n.onrender.com/webhook/waha`

(When you click **Test workflow / Listen for test event** in the editor, n8n uses a temporary `/webhook-test/...` address instead. It works only while the editor is waiting.)

## 4. Connect Clipora and WAHA

### Clipora backend (Render → Clipora API service → Environment)

| Variable | Value |
|---|---|
| `N8N_CONTACT_WEBHOOK_URL` | `https://clipora-n8n.onrender.com/webhook/clipora-contact` |
| `N8N_WEBHOOK_SECRET` | the same long random text as `CLIPORA_WEBHOOK_SECRET` in n8n |

The backend calls the webhook after a contact message has been emailed. This happens after the visitor already has their answer, so it never makes them wait or fail. The backend waits up to 90 seconds for n8n (enough for it to wake up on Render's free plan). If that fails, it tries once more 10 seconds later. If n8n still can't be reached, the backend only logs a `[n8n]` warning.

### WAHA server (its Environment settings)

| Variable | Value |
|---|---|
| `WHATSAPP_HOOK_URL` | `https://clipora-n8n.onrender.com/webhook/waha` |
| `WHATSAPP_HOOK_EVENTS` | `message` |
| `WHATSAPP_HOOK_CUSTOM_HEADERS` | `X-Clipora-Secret:<the same secret as CLIPORA_WEBHOOK_SECRET>` |

The assistant only answers requests that carry this secret header, so strangers cannot make our number send messages.
Start the WAHA session named `default` and link it to our WhatsApp number by scanning the QR code (see the WAHA docs).

## 5. Test each workflow

### Contact alert

1. Open https://clipora-pi.vercel.app/contact and send a message with the form.
2. Within a few seconds you should get a WhatsApp message on `ADMIN_WHATSAPP` that starts with "📩 New Clipora contact message".
3. In n8n, open the workflow → **Executions** to see each run (green = success).

You can also test it directly from a terminal (replace `YOUR_SECRET`):

```bash
curl -i -X POST https://clipora-n8n.onrender.com/webhook/clipora-contact \
  -H "Content-Type: application/json" \
  -H "X-Clipora-Secret: YOUR_SECRET" \
  -d '{"type":"contact","name":"Test","email":"test@example.com","subject":"Hello","message":"This is a test message.","createdAt":"2026-01-01T00:00:00Z"}'
```

- Right secret → `HTTP 200` with `{"ok": true}` and a WhatsApp alert.
- Wrong or missing secret → `HTTP 401` with `{"ok": false, "error": "Unauthorized"}` and no alert.

### WhatsApp assistant

From **another** phone (not the number linked to WAHA), send WhatsApp messages to our number:

1. "What styles does Clipora have?" → a short answer from Gemini.
2. "I want to talk to a human" → you get "🙋 A WhatsApp user asked for a human…" on `ADMIN_WHATSAPP`, and the sender gets
   "Thanks! A team member will get back to you soon."
3. Messages in groups, status updates, channels and your own sent messages are ignored on purpose.

If Gemini fails (wrong key, limit reached, timeout), the sender gets a short "Sorry, I can't answer right now…" message instead.
To change what the assistant knows or how it answers, open the **Read message** node and edit the `instructions` field.

## Troubleshooting

- **Nothing happens / 404:** the workflow is not **Active**, or the address has a typo (`/webhook/`, not `/webhook-test/`).
- **401 from the contact alert:** `N8N_WEBHOOK_SECRET` (Clipora) and `CLIPORA_WEBHOOK_SECRET` (n8n) are not exactly the same.
- **Assistant never answers:** check `WHATSAPP_HOOK_URL` and `WHATSAPP_HOOK_CUSTOM_HEADERS` on WAHA, and that the WAHA session is `WORKING`.
- **"access to env vars denied":** set `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` on the n8n service and redeploy.
- **WAHA errors (401):** `WAHA_API_KEY` in n8n does not match the WAHA server.
- **The first alert after a quiet period is slow:** Render's free plan puts n8n to sleep after 15 minutes, and waking up takes
  about a minute. The backend waits for it (up to 90 seconds, then one retry), so the alert arrives a little late. The email is not affected.
