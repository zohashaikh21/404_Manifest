# 🛡️ PhishSense — Product Development Document

**Version:** 1.1  
**Platform:** Chrome Extension (Manifest V3)  
**Target:** Gmail Web (`https://mail.google.com`)  
**Last Updated:** April 2026  

---

## 1. Product Vision

PhishSense transforms Gmail from a passive inbox into an **active security layer**. By running entirely client-side, it delivers real-time phishing detection, email triage, and safe content preview without any data ever leaving the user's browser.

### Core Value Proposition

> *"See the threat before you open the email."*

- **For everyday users** — Prevent falling victim to phishing, credential theft, and social engineering
- **For power users** — Intelligent inbox sorting that surfaces what matters and buries what doesn't
- **For security-conscious teams** — Exportable threat reports and full explainability on every detection

---

## 2. Product Architecture

### 2.1 System Overview

```
┌──────────────────────────────────────────────────────────┐
│                    Gmail Web Page                         │
│                                                          │
│  ┌──────────────┐   ┌─────────────────────────────────┐  │
│  │  Email Rows   │──▶│         content.js              │  │
│  │  (tr.zA)      │   │                                 │  │
│  └──────────────┘   │  ┌───────────┐  ┌────────────┐  │  │
│                      │  │   Risk    │  │  Category  │  │  │
│                      │  │ Analyzer  │  │ Classifier │  │  │
│                      │  └─────┬─────┘  └─────┬──────┘  │  │
│                      │        ▼               ▼         │  │
│                      │  ┌─────────────────────────────┐ │  │
│                      │  │    Classification Cache     │ │  │
│                      │  │   (chrome.storage.local)    │ │  │
│                      │  └─────────────────────────────┘ │  │
│                      │                                   │  │
│                      │  ┌───────────┐  ┌──────────────┐ │  │
│                      │  │  Threat   │  │   Sandbox    │ │  │
│                      │  │  Modal    │  │    View      │ │  │
│                      │  └───────────┘  └──────────────┘ │  │
│                      │                                   │  │
│                      │  ┌───────────┐  ┌──────────────┐ │  │
│                      │  │   Link    │  │   Badge /    │ │  │
│                      │  │ Warning   │  │   Sorting    │ │  │
│                      │  └───────────┘  └──────────────┘ │  │
│                      └─────────────────────────────────┘  │
│                                                          │
│  ┌──────────────────────────────────────────────────────┐│
│  │                background.js                         ││
│  │              (Badge Management)                      ││
│  └──────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────┘

┌──────────────────────────────────────┐
│         Extension Popup              │
│  ┌──────────┐  ┌──────────────────┐  │
│  │popup.html│  │    popup.js      │  │
│  │popup.css │  │ (Dashboard UI)   │  │
│  └──────────┘  └──────────────────┘  │
└──────────────────────────────────────┘
```

### 2.2 Component Breakdown

| Component | File | Role | Runs On |
|---|---|---|---|
| **Content Engine** | `content.js` | Core logic — classification, interception, sandbox, link protection | Gmail page (injected) |
| **Content Styles** | `styles.css` | All injected UI — badges, modals, overlays | Gmail page (injected) |
| **Service Worker** | `background.js` | Badge count relay, tab cleanup | Background (Chrome runtime) |
| **Popup Dashboard** | `popup.html/css/js` | Settings UI, stats, contacts, export | Extension popup |
| **Manifest** | `manifest.json` | Extension declaration, permissions, injection rules | Chrome |

### 2.3 Data Flow

```
Email Row Appears in DOM
         │
         ▼
   MutationObserver fires
         │
         ▼
   processEmails() iterates rows
         │
         ├── Cache HIT ──▶ Restore badge from PS_CACHE
         │
         └── Cache MISS
              │
              ▼
         classify(subject, snippet, sender, displayName)
              │
              ├── analyzeRisk() ──▶ score ≥ 60? ──▶ RISKY
              │
              └── classifyCategory() ──▶ Work | Personal | Updates | Promo | Broadcast | General
                        │
                        ▼
                  Insert badge, set row order, update cache
                        │
                        ▼
                  updateBadge() ──▶ background.js ──▶ Chrome action badge
```

---

## 3. Feature Specifications

### 3.1 Email Classification System

#### 3.1.1 Category Taxonomy

| Priority | Category | Badge | Trigger Logic |
|---|---|---|---|
| 0 | Risky | ❗ Red | Risk score ≥ 60 (multi-signal analysis) |
| 1 | Work | ⭐ Gold | Work keywords + professional domain + reply threads |
| 2 | Personal | 💗 Pink | Trusted contacts + free email + phone numbers + short subjects |
| 3 | Updates | 🔵 Blue | OTP/codes + order confirmations + transactional signals |
| 4 | Broadcast | 🟡 Yellow | Newsletter keywords + bulk sender prefixes + unsubscribe links |
| 5 | Promo | ⚪ Gray | Sales/discount keywords + percentage/dollar amounts |
| 6 | General | ⚫ Dim | No strong signals from any category |

#### 3.1.2 Classification Pipeline

1. **Risk-first** — `analyzeRisk()` always runs first. If score ≥ 60, email is flagged Risky immediately
2. **Category scoring** — If not risky, `classifyCategory()` computes weighted scores for Work, Personal, Updates, Promo, and Broadcast
3. **Winner-takes-all** — Highest-scoring non-zero category wins. If all scores are 0, defaults to General
4. **Cache persistence** — Result stored in `chrome.storage.local` keyed by Gmail's `data-legacy-message-id`

#### 3.1.3 Risk Scoring Engine — Detailed Mechanics

**Signal Group Matching (Diminishing Returns)**
```
groupScore = baseWeight + (hitCount - 1) × (baseWeight × 0.5)
```
- First keyword match: full weight
- Each additional match in same group: half weight
- Prevents single-group keyword flooding from dominating the score

**Subject-Line Boost**
```
boost = subjectHit ? 1.4 : 1.0
finalGroupScore = round(groupScore × boost)
```
Phishing emails deliberately craft subject lines — hits there are weighted 40% higher.

**Multi-Group Escalation**
```
if (activeGroups ≥ 3) score += 20
```
Emails combining urgency + social engineering + credential requests are exponentially more dangerous.

**Trusted Sender Dampening**
```
if (trustedDomain) score = max(0, score - 45)
```
Emails from verified senders (Google, Amazon, GitHub, etc.) get a significant score reduction.

---

### 3.2 Threat Interception System

#### 3.2.1 Overview
When a user clicks on any email row tagged as **Risky**, PhishSense intercepts the click event in the **capture phase** (before Gmail's handlers fire), prevents navigation, and displays a full-screen threat modal.

#### 3.2.2 Interception Flow

```
User clicks risky email row
         │
         ▼
   capture-phase click listener fires
         │
         ├── row has .ps-risky badge? ──▶ NO ──▶ pass through
         │
         └── YES
              │
              ├── data-ps-allow-open === 'true'? ──▶ YES ──▶ pass through (bypass)
              │
              └── NO ──▶ preventDefault() + stopImmediatePropagation()
                          │
                          ▼
                    showThreatModal(emailData)
                          │
                          ├── Parse cached reason string into explainability items
                          ├── Render structured signals in modal
                          │
                          └── User chooses:
                               │
                               ├── Cancel ──▶ Close modal, stay in inbox
                               │
                               ├── Proceed anyway ──▶ Set psAllowOpen flag,
                               │                      re-click row, clear flag after 500ms
                               │
                               └── Safe Sandbox View ──▶ Set psAllowOpen flag,
                                                         re-click row, poll for .a3s.aiL,
                                                         capture & sanitize body, show overlay
```

#### 3.2.3 Explainability Output

The reason string from the classifier (e.g., `Risk score 92 — urgency: "immediately", "urgent" | socialEngineering: "verify your account"`) is parsed into structured items:

| Internal Signal | Display Label |
|---|---|
| `urgency` | Pressure Tactic / Urgency Analysis |
| `socialEngineering` | Social Engineering / Identity Spoofing |
| `credentialRequest` | Credential / Data Harvesting |
| `fearTrigger` | Fear & Reward Manipulation |
| `Brand spoof` | Brand Impersonation |
| `Lookalike domain` | Lookalike Domain Detection |
| `Free email` | Free Email Impersonation |
| `URL shortener` | Suspicious URL Shortener |
| `Link uses raw IP address` | Suspicious Link Detection |
| `Risky sender TLD` | Risky Domain Extension |
| `Multiple manipulation tactics detected` | Multi-Vector Attack |

Each matched keyword is highlighted in orange beside its category label.

---

### 3.3 Safe Sandbox View

#### 3.3.1 Purpose
Allows users to read the text content of a risky email without executing any embedded threats.

#### 3.3.2 Sanitization Steps (In Order)

| Step | What's Removed | Why |
|---|---|---|
| 1 | `<script>` tags | Prevent JavaScript execution |
| 2 | `<img>` elements | Block tracking pixels and malicious image payloads |
| 3 | `<iframe>` elements | Prevent embedded page loads and clickjacking |
| 4 | Link `href` + `onclick` | Prevent accidental navigation to phishing sites |
| 5 | `<style>` tags | Block CSS-based tracking (e.g., `url()` in background-image) |
| 6 | `on*` attributes | Strip all inline event handlers from every element |
| 7 | `<form>` elements | Convert to inert `<div>` to prevent data submission |

#### 3.3.3 Visual Treatment
- Links are rendered with `text-decoration: line-through` and `pointer-events: none`
- Images are `display: none`
- Buttons/inputs are `opacity: 0.3` and non-interactive
- Sticky header badge: *"Scripts disabled. Trackers disabled. Images blocked."*

#### 3.3.4 Implementation Detail
The sandbox clones Gmail's email body DOM node (`.a3s.aiL`), applies all sanitization to the **clone**, and renders it inside a separate overlay. The original email body in Gmail is untouched.

---

### 3.4 Link Protection

#### 3.4.1 Triggers
Activates when a user clicks any `<a>` tag inside an open email body (`.a3s`):

| Condition | Warning Reason |
|---|---|
| URL contains a known shortener (bit.ly, tinyurl.com, etc.) | `Uses URL shortener (domain)` |
| URL uses `http://` (not HTTPS) | `Unencrypted HTTP connection — data sent in plain text` |

#### 3.4.2 Gmail URL Unwrapping
Gmail wraps outbound links: `https://www.google.com/url?q=REAL_URL`  
PhishSense decodes the `q` parameter to check the actual destination URL.

#### 3.4.3 User Actions
- **← Go Back** — Dismisses the warning
- **Open Anyway** — Opens the original link in a new tab with `noopener,noreferrer`

---

### 3.5 Smart Sorting

#### 3.5.1 Mechanism
Uses CSS Flexbox `order` property on inbox rows — **no DOM reordering**.

```
parent.style.display = 'flex'
parent.style.flexDirection = 'column'
row.style.order = priorityValue + 1
```

#### 3.5.2 Why CSS-Only?
Gmail maintains internal state tied to DOM node order. Reordering nodes would:
- Break click handlers and selection tracking
- Cause visual glitches on pagination
- Potentially corrupt Gmail's AJAX state

CSS `order` achieves visual reordering without touching the DOM tree.

#### 3.5.3 Inbox-Only Guard
Sorting only activates when `isInboxView()` returns true (hash is `#inbox` or empty). In Spam, All Mail, or other views, flex is cleaned up to avoid collapsing rows in Gmail's shared `<tbody>`.

---

### 3.6 Extension Popup Dashboard

#### 3.6.1 Inbox Stats
Live counters computed from the classification cache (`ps_cache`), not a separate counter store. This ensures counts are always accurate and never drift out of sync.

#### 3.6.2 Trusted Contacts Manager
- Add/remove email addresses
- Stored in `chrome.storage.local` as `ps_contacts` array
- Emails from trusted contacts get +100 Personal score, guaranteeing Personal classification

#### 3.6.3 Feature Toggles

| Toggle Key | Storage Key | Default |
|---|---|---|
| Smart Sorting | `feat_sort` | ON |
| Link Protection | `feat_link` | ON |
| Risky Highlighting | `feat_highlight` | ON |

Changes propagate immediately to the content script via `chrome.storage.onChanged`.

#### 3.6.4 Export Report
Generates a JSON file:
```json
{
  "generatedAt": "2026-04-17T...",
  "totalScanned": 142,
  "breakdown": { "risky": 3, "work": 28, "personal": 41, ... },
  "riskyEmailCount": 3,
  "riskyEmails": [
    {
      "messageId": "abc123",
      "subject": "Urgent: Verify your account immediately",
      "sender": "security-alert@paypa1.com",
      "reason": "Risk score 127 — urgency: \"immediately\" | ...",
      "detectedAt": "2026-04-16T..."
    }
  ]
}
```

---

## 4. Signal Database

### 4.1 Risk Signal Tables

#### Urgency Keywords (20 entries, weight: 20)
`immediately`, `urgent`, `urgently`, `asap`, `right away`, `right now`, `act now`, `act immediately`, `time sensitive`, `time-sensitive`, `expires soon`, `expiring`, `last chance`, `24 hours`, `48 hours`, `72 hours`, `today only`, `limited time`, `deadline`, `don't delay`

#### Social Engineering Keywords (24 entries, weight: 28)
`verify your account`, `confirm your account`, `validate your account`, `unusual activity`, `suspicious activity`, `suspicious login`, `unauthorized access`, `unauthorized login`, `security alert`, `security notice`, `account suspended`, `account locked`, `account disabled`, `account will be`, `access suspended`, `we have detected`, `we noticed`, `we have noticed`, `verify your identity`, `identity verification`, `action required`, `your account has been`, `unusual sign-in`, `sign-in attempt`

#### Credential Request Keywords (18 entries, weight: 38)
`enter your password`, `provide your password`, `reset your password`, `update your password`, `confirm your details`, `verify your details`, `provide your details`, `click to verify`, `click here to confirm`, `update your payment`, `update your billing`, `update payment method`, `enter your credit card`, `card details`, `bank details`, `social security`, `date of birth`, `mother's maiden`

#### Fear Trigger Keywords (18 entries, weight: 30)
`will be terminated`, `will be deleted`, `will be suspended`, `will be closed`, `failure to respond`, `failure to verify`, `or your account`, `legal action`, `law enforcement`, `irs`, `tax refund`, `tax return`, `government refund`, `you have won`, `you've been selected`, `congratulations you`, `lottery`, `prize`, `claim your reward`, `inheritance`, `wire transfer`, `western union`

### 4.2 URL Shorteners (10 entries)
`bit.ly`, `tinyurl.com`, `t.co`, `ow.ly`, `goo.gl`, `short.io`, `rb.gy`, `cutt.ly`, `shorturl.at`, `is.gd`

### 4.3 Lookalike Domain Patterns (10 entries)
`paypa1`, `g00gle`, `g0ogle`, `amaz0n`, `amaz-on`, `faceb00k`, `micros0ft`, `appl3`, `netfl1x`, `paypai`

### 4.4 Risky TLDs (13 entries)
`.xyz`, `.tk`, `.ml`, `.ga`, `.cf`, `.gq`, `.pw`, `.top`, `.click`, `.link`, `.work`, `.party`, `.loan`

### 4.5 Brand Domain Registry (20 brands)
PayPal, Google, Apple, Amazon, Microsoft, Facebook, Instagram, Netflix, Twitter/X, LinkedIn, Dropbox, Spotify, Uber, Coinbase, Binance, FedEx, UPS, DHL, USPS, IRS

### 4.6 Trusted Domains (15 entries)
`google.com`, `gmail.com`, `amazon.com`, `microsoft.com`, `apple.com`, `linkedin.com`, `github.com`, `slack.com`, `notion.so`, `zoom.us`, `atlassian.com`, `dropbox.com`, `stripe.com`, `sendgrid.net`, `mailchimp.com`

### 4.7 Category Signal Tables

| Category | Keyword Count | Weight | Example Keywords |
|---|---|---|---|
| Work | 30 | 15 | meeting, interview, deadline, project, invoice, schedule |
| Updates | 26 | 22 | otp, verification code, order confirmed, tracking number |
| Promo | 24 | 20 | sale, discount, coupon, cashback, free shipping |
| Broadcast | 14 | 22 | newsletter, digest, unsubscribe, mailing list |

---

## 5. Technical Design Decisions

### 5.1 Why Client-Side Only?
- **Privacy** — No email content ever leaves the browser
- **Speed** — No network latency for classification (sub-millisecond per email)
- **Reliability** — Works offline, no server dependencies
- **Trust** — Users can audit every line of code

### 5.2 Why MutationObserver + Polling?
Gmail is a complex SPA that lazy-loads content. The hybrid approach covers all scenarios:
- **MutationObserver** — Catches dynamically added email rows
- **Polling (300ms × 20 attempts)** — Handles initial page load when rows aren't yet in the DOM
- **Fallback observer** — If polling times out, attaches an observer that fires when rows eventually appear

### 5.3 Why CSS `order` Instead of DOM Reordering?
Gmail's JavaScript maintains internal state (selection tracking, keyboard navigation, AJAX endpoints) tied to the DOM order. CSS `order` provides visual reordering without breaking any of Gmail's internal logic.

### 5.4 Why Clone + Sanitize for Sandbox?
Modifying Gmail's actual email body would:
- Break Gmail's reply/forward functionality
- Trigger re-renders that could cause data loss
- Be irreversible without a page reload

Cloning the node and sanitizing the copy is non-destructive and deterministic.

### 5.5 Why Capture-Phase Event Listeners?
Gmail attaches its own click handlers that navigate to the email view. By using capture-phase listeners (`addEventListener(..., true)`), PhishSense intercepts clicks **before** Gmail processes them, enabling reliable interception and prevention.

### 5.6 Why Debounced Cache Saves?
Each email classification triggers a cache update. Without debouncing, processing 50 emails would cause 50 separate `chrome.storage.local.set()` calls. The 500ms debounce batches writes, reducing I/O overhead.

---

## 6. State Management

### 6.1 Storage Schema

| Key | Type | Description |
|---|---|---|
| `ps_cache` | `Object<messageId, CacheEntry>` | Classification results keyed by Gmail message ID |
| `ps_counts` | `Object<categoryId, number>` | Legacy counter store (popup now derives from cache) |
| `ps_contacts` | `string[]` | Trusted email addresses |
| `feat_sort` | `boolean` | Smart Sorting toggle |
| `feat_link` | `boolean` | Link Protection toggle |
| `feat_highlight` | `boolean` | Risky Highlighting toggle |
| `top_category` | `string` | Pinned category for priority sorting |

### 6.2 Cache Entry Schema

```javascript
{
  categoryId: 'risky',           // Category ID string
  reason:     'Risk score 92 — urgency: "immediately" | ...',
  subject:    'Urgent: Verify your account',  // Truncated to 100 chars
  sender:     'security@paypa1.com',          // Truncated to 80 chars
  timestamp:  1713312000000                    // Date.now()
}
```

### 6.3 Cross-Component Communication

| From | To | Mechanism |
|---|---|---|
| Content → Background | Badge count | `chrome.runtime.sendMessage` |
| Popup → Content | Feature toggles, contacts, cache clear | `chrome.storage.onChanged` listener |
| Content → Popup | Classification results | Shared `chrome.storage.local` (ps_cache) |

---

## 7. Gmail DOM Integration

### 7.1 Selector Dependency Map

| Component | Selector | Element | Risk of Breaking |
|---|---|---|---|
| Row detection | `tr.zA` | Email row | Medium — core Gmail selector |
| Subject | `.y6` | Subject container | Medium |
| Snippet | `.y2` | Preview text | Medium |
| Sender | `.yP`, `.zF` | Sender element | Medium |
| Email body | `.a3s` | Message body | Low — stable across years |
| Active body | `.a3s.aiL` | Visible message body | Low |
| Message ID | `data-legacy-message-id` | Row attribute | Low — Gmail's stable ID |

### 7.2 Gmail SPA Navigation

Gmail uses `pushState` and hash changes for navigation. PhishSense handles this via:

```javascript
setInterval(() => {
  if (window.location.hash !== PS_LAST_HASH) {
    // Clean up flex, reset processed flags
  }
}, 500);
```

---

## 8. UI/UX Design Specifications

### 8.1 Design System

| Token | Value | Usage |
|---|---|---|
| Background (primary) | `#0d0e15` | Modal backgrounds, popup base |
| Background (secondary) | `#111320` | Cards, sections, explainability panel |
| Background (tertiary) | `#1a1d27` | Input fields, buttons, code blocks |
| Border (default) | `#1e2029` | Section dividers, cards |
| Border (interactive) | `#2d313f` | Input borders, button outlines |
| Text (primary) | `#e0e6ed` | Headings, primary content |
| Text (secondary) | `#c9d1d9` | Body text, descriptions |
| Text (muted) | `#8b949e` | Labels, helper text |
| Text (dim) | `#5a6070` | Meta information, badges |
| Accent (danger) | `#ff3b3b` | Risk badges, cancel buttons, warnings |
| Accent (warning) | `#ff6b3b` | Explainability border, signal highlights |
| Accent (match) | `#ff9f43` | Matched keyword highlights |
| Accent (success) | `#00e68a` → `#00cc7a` | Sandbox button gradient |
| Accent (active) | `#00ffaa` | Toggle switches, save button |
| Font | Inter | All UI elements |

### 8.2 Animation Specifications

| Element | Animation | Duration | Easing |
|---|---|---|---|
| Link warning modal | Slide in + scale | 180ms | ease-out |
| Threat modal | Slide in + scale | 220ms | ease-out |
| Threat top bar | Opacity pulse | 2000ms | ease-in-out (infinite) |
| Sandbox overlay | Fade in | 250ms | ease-out |
| Input error | Horizontal shake | 300ms | ease |
| Sandbox button hover | Translate Y + shadow | 200ms | ease |

### 8.3 Z-Index Stack

| Layer | Z-Index | Element |
|---|---|---|
| Link warning overlay | 999999 | `#ps-overlay` |
| Threat modal | 999998 | `#ps-threat-modal` |
| Sandbox view | 999997 | `#ps-sandbox-overlay` |

---

## 9. Testing Scenarios

### 9.1 Risk Detection Test Cases

| Test Email | Expected Result | Key Signals |
|---|---|---|
| Subject: "Urgent: Verify your account immediately" | ❗ Risky (score ~80+) | urgency + socialEngineering |
| Sender: `support@paypa1.com` | ❗ Risky | Lookalike domain |
| Subject: "Your invoice for March" from `cfo@company.com` | ⭐ Work | Work keywords + professional domain |
| Subject: "Your OTP is 482917" from `noreply@google.com` | 🔵 Updates | OTP keyword + verification code + trusted sender |
| Subject: "50% off everything today!" from `deals@shop.xyz` | ⚪ Promo + risky TLD flag | Promo keywords + risky TLD |
| From a trusted contact email | 💗 Personal | `ps_contacts` whitelist match |

### 9.2 Threat Interception Test Cases

| Action | Expected Behavior |
|---|---|
| Click risky email row | Threat modal appears, Gmail navigation blocked |
| Click "Cancel" | Modal closes, user stays in inbox |
| Click "Proceed anyway" | Modal closes, email opens normally in Gmail |
| Click "Safe Sandbox View" | Modal closes, email opens in Gmail, sandbox overlay appears with sanitized content |
| Click non-risky email row | Normal Gmail behavior, no interception |
| Click risky email row after "Proceed anyway" used | Threat modal appears again (flag is cleared after 500ms) |

### 9.3 Sandbox Sanitization Test Cases

| Element in Original Email | Sandbox Behavior |
|---|---|
| `<script>alert('xss')</script>` | Completely removed |
| `<img src="tracker.gif" width="1">` | Completely removed |
| `<a href="http://phish.xyz">Click here</a>` | Rendered as struck-through, non-clickable text |
| `<iframe src="evil.html">` | Completely removed |
| `<div onclick="steal()">` | `onclick` attribute stripped |
| `<form action="phish.php">` | Converted to inert `<div>` |
| `<style>body{background:url('track.php')}</style>` | Completely removed |

### 9.4 Link Protection Test Cases

| Link URL | Expected Behavior |
|---|---|
| `https://bit.ly/xyz123` | Warning: "Uses URL shortener (bit.ly)" |
| `http://example.com/page` | Warning: "Unencrypted HTTP connection" |
| `https://www.google.com/url?q=http://phish.xyz` | Unwrapped, warning for HTTP |
| `https://legitimate-site.com/page` | No warning, normal navigation |

---

## 10. Performance Characteristics

| Metric | Value | Notes |
|---|---|---|
| Classification time per email | < 1ms | Pure string matching, no ML inference |
| Initial load detection | 300ms – 6000ms | Adaptive polling until Gmail rows render |
| Cache write frequency | ≤ 2/second | 500ms debounce batches rapid classifications |
| Memory footprint | ~2–5 MB | Cache grows with inbox size; no upper bound enforced |
| DOM mutations per email | 1 | Single badge insertion per row |
| CSS reflow impact | Minimal | `order` changes don't trigger layout recalculation |

---

## 11. Known Limitations

| Limitation | Impact | Mitigation |
|---|---|---|
| Gmail DOM selectors may change | Badges and sorting could break | Selectors are industry-standard; monitor Gmail updates |
| Keyword-only detection (no ML/NLP) | False positives/negatives possible | Multi-signal scoring with diminishing returns reduces noise |
| No analysis of attachments | Malicious attachments undetected | Out of scope for content script (no file system access) |
| Cache grows unboundedly | Storage could fill on high-volume accounts | "Clear Counts" button resets cache; TTL eviction planned |
| Sandbox view requires email to load first | Brief flash of real email before sandbox covers it | Gmail's network request happens regardless; sandbox appears within ~300ms |
| No multi-language support | Non-English phishing may evade detection | Signal tables are English-only; i18n planned |

---

## 12. Future Roadmap

### Phase 2 — Enhanced Detection
- [ ] ML-based classifier using TensorFlow.js (runs client-side)
- [ ] Header analysis (SPF/DKIM/DMARC result parsing)
- [ ] Attachment type and extension risk scoring
- [ ] Multi-language keyword tables (Spanish, Hindi, French, German)

### Phase 3 — Enterprise Features
- [ ] Team-wide shared threat intelligence feed
- [ ] Admin-configurable keyword lists and thresholds
- [ ] Centralized reporting dashboard
- [ ] Integration with SIEM platforms (Splunk, Sentinel)

### Phase 4 — Cross-Platform
- [ ] Outlook Web support (`outlook.live.com`, `outlook.office.com`)
- [ ] Firefox extension port
- [ ] Mobile companion app (threat notification sync)

### Phase 5 — Advanced Sandbox
- [ ] Render email in isolated `<iframe>` with `sandbox` attribute
- [ ] Screenshot-based preview (no DOM at all)
- [ ] URL reputation lookup via Safe Browsing API
- [ ] Whois/domain age check for sender domains

---

## 13. Development Setup

### Prerequisites
- Chrome v120+ (Manifest V3 support)
- No build tools required — pure vanilla JavaScript

### Local Development
```bash
# Clone the repo
git clone <repo-url>
cd PhishSense

# Load in Chrome
# 1. Navigate to chrome://extensions/
# 2. Enable Developer Mode
# 3. Click "Load unpacked" → select this directory
# 4. Open Gmail — PhishSense activates automatically
```

### Making Changes
- Edit `content.js` → reload the extension from `chrome://extensions/` → refresh Gmail
- Edit `popup.*` → close and reopen the popup
- Edit `styles.css` → reload extension → refresh Gmail
- Edit `background.js` → Chrome auto-reloads the service worker

### Debugging
- **Content script console:** Open Gmail → F12 → Console (look for `PhishSense` logs)
- **Background script:** `chrome://extensions/` → PhishSense → "service worker" link
- **Popup:** Right-click extension icon → "Inspect popup"
- **Storage viewer:** F12 → Application → Local Storage → `chrome.storage.local`

---

## 14. Version History

| Version | Date | Changes |
|---|---|---|
| 1.0 | March 2026 | Initial release — classification, badges, sorting, link warning, popup dashboard |
| 1.1 | April 2026 | Added threat interception modal, safe sandbox view, explainability output, export report |
