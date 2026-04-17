# 🛡️ PhishSense

**Smart Gmail Security & Priority Engine — Chrome Extension**

PhishSense is a client-side Chrome extension that brings real-time phishing detection, intelligent email categorization, and proactive threat interception directly into your Gmail inbox. It operates entirely within the browser — no external servers, no data leaves your machine.

---

## ✨ Features at a Glance

| Feature | Description |
|---|---|
| 🔴 **Phishing Detection** | Multi-signal risk scoring engine analyzes subject lines, snippets, sender domains, and URL patterns to flag dangerous emails |
| 🏷️ **Auto-Categorization** | Every email is classified into one of 7 categories: Risky, Work, Personal, Updates, Broadcast, Promo, General |
| ⚠️ **Threat Interception** | Clicking a risky email triggers a full-screen modal explaining *why* it's dangerous, with explainability output |
| 🛡️ **Safe Sandbox View** | Preview risky email content with scripts disabled, trackers blocked, images removed, and all links neutered |
| 🔗 **Link Protection** | Intercepts clicks on suspicious links (URL shorteners, raw IPs, HTTP links) inside email bodies with a warning overlay |
| 📊 **Smart Sorting** | Reorders inbox rows by priority using CSS `order` (no DOM mutation — preserves Gmail's internal state) |
| 💗 **Trusted Contacts** | Whitelist specific email addresses so they're always classified as Personal |
| ⭐ **Priority Pinning** | Pin any category to the top of your inbox |
| 📈 **Inbox Dashboard** | Real-time counters for every category, viewable in the extension popup |
| 📥 **Export Report** | One-click JSON export of all scanned emails and risky detections |

---

## 📸 How It Works

### 1. Inbox Classification
When Gmail loads, PhishSense scans every email row (`tr.zA`) and injects a color-coded badge:

- **❗ Risky** — Red badge, red row highlight, red left border
- **⭐ Work** — Gold badge
- **💗 Personal** — Pink badge
- **🔵 Updates** — Blue badge (OTP, shipping, receipts)
- **🟡 Broadcast** — Yellow badge (newsletters, digests)
- **⚪ Promo** — Gray badge (sales, discounts, coupons)
- **⚫ General** — Dim badge (no strong signals)

### 2. Threat Interception Modal
When a user clicks on a risky email, PhishSense **blocks the click** and shows a threat interception modal with:

- **"High Risk Threat Detected"** warning header
- **Explainability Output** — Structured breakdown of exactly which risk signals triggered, with human-readable labels like:
  - `Pressure Tactic / Urgency Analysis: 'immediately'`
  - `Social Engineering / Identity Spoofing: 'verify your account'`
  - `Credential / Data Harvesting: 'enter your password'`
- **Three action buttons:**
  - 🛡️ **Safe Sandbox View** — Opens the email in a sandboxed, neutered viewer
  - **Proceed anyway** — Bypasses the warning and opens the email normally
  - **Cancel** — Returns to the inbox

### 3. Safe Sandbox View
The sandbox view presents the email content with all dangerous elements stripped:

- ✅ **Scripts** — Removed
- ✅ **Tracking pixels / Images** — Removed
- ✅ **Iframes** — Removed
- ✅ **Links** — `href` stripped, visually struck through, click disabled
- ✅ **Style tags** — Removed (can contain CSS-based tracking)
- ✅ **Event handlers** — All `on*` attributes stripped from every element
- ✅ **Forms** — Converted to inert `<div>` containers

The sandbox header displays: `Scripts disabled. Trackers disabled. Images blocked.`

### 4. Link Protection
When a user clicks any link inside an open email body, PhishSense checks for:

- **URL shorteners** (bit.ly, tinyurl.com, t.co, etc.)
- **Unencrypted HTTP** connections
- **Gmail URL wrapping** is decoded to check the real destination

If suspicious, a warning overlay appears showing the real URL and asking the user to confirm before proceeding.

---

## 🧠 Risk Scoring Engine

The risk analyzer uses a **weighted, multi-signal scoring system** with diminishing returns:

### Signal Groups

| Group | Base Weight | What It Detects |
|---|---|---|
| **Urgency** | 20 | "immediately", "act now", "24 hours", "last chance" |
| **Social Engineering** | 28 | "verify your account", "unusual activity", "security alert" |
| **Credential Request** | 38 | "enter your password", "update your payment", "bank details" |
| **Fear Trigger** | 30 | "will be suspended", "legal action", "you have won", "lottery" |

### Additional Risk Signals

| Signal | Score Impact |
|---|---|
| Brand impersonation (display name vs. domain mismatch) | +65 |
| Lookalike domain (paypa1, g00gle, amaz0n) | +55 |
| Raw IP address in links | +45 |
| Free email claiming to be a service | +40 |
| Risky TLD (.xyz, .tk, .ml, .click) | +32 |
| URL shortener in body | +22 |
| Multi-group escalation (3+ tactic groups) | +20 |
| **Trusted sender domain** | **-45** (reduces score) |

### Scoring Mechanics

- **First keyword hit** in a group: full weight
- **Additional hits** in same group: half weight (diminishing returns)
- **Subject-line hits**: boosted 1.4× (phishing subjects are more deliberate)
- **Risk threshold**: score ≥ 60 → classified as Risky
- Cache persists via `chrome.storage.local` keyed by Gmail's `data-legacy-message-id`

---

## 📂 File Structure

```
PhishSense/
├── manifest.json      # Chrome Extension manifest (MV3)
├── background.js      # Service worker — badge count management
├── content.js         # Core engine — classification, risk analysis,
│                      #   threat interception, sandbox view, link protection
├── styles.css         # Content script styles — badges, overlays, modals
├── popup.html         # Extension popup UI
├── popup.css          # Popup styles — dark theme, cards, toggles
├── popup.js           # Popup logic — counters, contacts, toggles, export
└── README.md          # This file
```

### File Responsibilities

| File | Lines | Purpose |
|---|---|---|
| `content.js` | ~1050 | The brain — runs inside Gmail, handles all classification, risk scoring, DOM manipulation, threat interception, and sandbox rendering |
| `styles.css` | ~510 | All injected UI styles — category badges, risk row highlights, link warning overlay, threat modal, sandbox view |
| `popup.html` | ~114 | Extension popup structure — stats dashboard, contacts manager, feature toggles, priority settings |
| `popup.css` | ~389 | Popup styling — dark theme with Inter font, card layout, toggle switches, chips |
| `popup.js` | ~183 | Popup logic — reads cache for live counts, manages trusted contacts, handles toggle persistence, JSON export |
| `background.js` | ~21 | Minimal service worker — relays badge count updates from content script to Chrome action badge |
| `manifest.json` | ~33 | MV3 manifest — declares permissions, content script injection rules, host permissions |

---

## 🚀 Installation

### From Source (Developer Mode)

1. **Clone or download** this repository
2. Open **Chrome** → navigate to `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **"Load unpacked"**
5. Select the `PhishSense/` directory
6. Open **Gmail** — PhishSense activates automatically

### Permissions Required

| Permission | Reason |
|---|---|
| `storage` | Persist classification cache, feature settings, contacts, and counts across sessions |
| `scripting` | Inject content scripts into Gmail |
| `tabs` | Clear badge when Gmail tab is closed |
| `https://mail.google.com/*` | Host permission — content script only runs on Gmail |

---

## ⚙️ Configuration

All settings are accessible from the extension popup (click the PhishSense icon in Chrome's toolbar):

### Feature Toggles
- **Smart Sorting** — Reorder inbox by category priority (default: ON)
- **Link Protection** — Intercept suspicious link clicks (default: ON)
- **Risky Highlighting** — Red background + border on risky rows (default: ON)

### Trusted Contacts
Add email addresses that should always be classified as **Personal**, regardless of content. Useful for contacts who send automated or formal-looking emails.

### Top Priority
Pin any single category to the absolute top of the inbox sort order. Useful for surfacing Work or Personal emails above everything else.

### Data Management
- **Clear Counts** — Resets the classification cache, triggering re-classification of all visible emails
- **Export Report** — Downloads a JSON file containing:
  - Total emails scanned
  - Category breakdown
  - Detailed list of all risky emails with subjects, senders, reasons, and timestamps

---

## 🔒 Privacy

- **100% client-side** — No external API calls, no data exfiltration
- **No network requests** — All classification happens in-browser using keyword matching and heuristic scoring
- **Local storage only** — Cache and settings stored in `chrome.storage.local`
- **No tracking** — PhishSense does not collect analytics, telemetry, or usage data
- **Open source** — Every line of code is auditable

---

## 🛠️ Technical Notes

### Gmail DOM Selectors
PhishSense hooks into Gmail's DOM using these class selectors (as of 2026):

| Selector | Element |
|---|---|
| `tr.zA` | Email row in inbox/list view |
| `.y6` | Subject line container |
| `.y2` | Snippet / preview text |
| `.yP`, `.zF` | Sender name element (has `email` attribute) |
| `.a3s` | Email body container (open email view) |
| `.a3s.aiL` | Active email body (used for sandbox capture) |

### SPA Navigation Handling
Gmail is a single-page application — navigating between Inbox, Spam, and All Mail doesn't reload the page. PhishSense handles this by:

1. Polling `window.location.hash` every 500ms
2. Cleaning up flex containers when leaving inbox view
3. Resetting `psDone` flags so badges re-render for new view rows

### CSS-Only Sorting
Sorting uses CSS `flex` + `order` on the parent `<tbody>` — no DOM node reordering. This preserves Gmail's internal click index mapping and avoids breaking Gmail's JavaScript state.

---

## 📝 License

This project is provided as-is for educational and personal use.
