console.log("PhishSense Loaded 🚀");

/* ================== FEATURES ================== */
let FEATURES = { sort: true, link: true, highlight: true };

try {
  chrome.storage.local.get(['feat_sort', 'feat_link', 'feat_highlight'], (res) => {
    FEATURES.sort = res.feat_sort !== false;
    FEATURES.link = res.feat_link !== false;
    FEATURES.highlight = res.feat_highlight !== false;
  });

  chrome.storage.onChanged.addListener((changes) => {
    if ('feat_sort' in changes) FEATURES.sort = changes.feat_sort.newValue !== false;
    if ('feat_link' in changes) FEATURES.link = changes.feat_link.newValue !== false;
    if ('feat_highlight' in changes) FEATURES.highlight = changes.feat_highlight.newValue !== false;

    if ('feat_sort' in changes || 'feat_highlight' in changes) {
      document.querySelectorAll('tr.zA').forEach(row => { row.dataset.psDone = ""; });
      if ('feat_sort' in changes && !changes.feat_sort.newValue) {
        cleanupFlexContainer();
        document.querySelectorAll('tr.zA').forEach(row => { row.style.order = ''; });
      }
    }
  });
} catch (e) { }

/* ================== USER PRIORITY ================== */
let USER_PRIORITY = {
  risky: 0, work: 1, personal: 2, updates: 3, broadcast: 4, promo: 5, general: 6
};

try {
  chrome.storage.local.get(['top_category'], (res) => {
    if (res.top_category && res.top_category !== "none") {
      USER_PRIORITY[res.top_category] = -1;
    }
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.top_category) {
      USER_PRIORITY = { risky: 0, work: 1, personal: 2, updates: 3, broadcast: 4, promo: 5, general: 6 };
      if (changes.top_category.newValue !== "none") {
        USER_PRIORITY[changes.top_category.newValue] = -1;
      }
      document.querySelectorAll('tr.zA').forEach(row => { row.dataset.psDone = ""; });
    }
  });
} catch (e) { }

/* ================== USER CONTACTS ================== */
let USER_CONTACTS = [];

try {
  chrome.storage.local.get(['ps_contacts'], (res) => {
    USER_CONTACTS = res.ps_contacts || [];
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.ps_contacts) {
      USER_CONTACTS = changes.ps_contacts.newValue || [];
      document.querySelectorAll('tr.zA').forEach(row => { row.dataset.psDone = ""; });
    }
  });
} catch (e) { }

/* ================== KNOWN SENDER DOMAINS ================== */
let PS_KNOWN_DOMAINS = new Set();

try {
  chrome.storage.local.get(['ps_known_domains'], (res) => {
    PS_KNOWN_DOMAINS = new Set(res.ps_known_domains || []);
  });
} catch (e) { }

let knownDomainSaveTimer = null;
function trackDomain(domain) {
  if (!domain) return false;
  if (PS_KNOWN_DOMAINS.has(domain)) return false;
  PS_KNOWN_DOMAINS.add(domain);
  clearTimeout(knownDomainSaveTimer);
  knownDomainSaveTimer = setTimeout(() => {
    try { chrome.storage.local.set({ ps_known_domains: [...PS_KNOWN_DOMAINS] }); } catch (e) { }
  }, 1000);
  return true; // first time seeing this domain
}

/* ================== VIEW DETECTION & FLEX CLEANUP ================== */
// Gmail is a SPA — navigating Inbox → Spam → All Mail doesn't reload the page.
// We must restore the container's display whenever the view changes, otherwise
// flex stays on the shared <tbody> and collapses rows in every non-inbox view.

let PS_FLEX_CONTAINER = null;

function cleanupFlexContainer() {
  if (PS_FLEX_CONTAINER) {
    PS_FLEX_CONTAINER.style.display = '';
    PS_FLEX_CONTAINER.style.flexDirection = '';
    PS_FLEX_CONTAINER.style.width = '';
    PS_FLEX_CONTAINER = null;
  }
}

function isInboxView() {
  const h = window.location.hash;
  // Matches #inbox, #inbox/p2, or bare URL (default Gmail landing = inbox)
  return h === '' || h === '#' || h === '#inbox' || h.startsWith('#inbox/');
}

// Poll for hash changes — Gmail's pushState navigation doesn't fire hashchange
let PS_LAST_HASH = window.location.hash;
setInterval(() => {
  const current = window.location.hash;
  if (current !== PS_LAST_HASH) {
    PS_LAST_HASH = current;
    cleanupFlexContainer();
    // Reset processed state so badges re-render for the new view's rows
    document.querySelectorAll('tr.zA').forEach(row => {
      row.style.order = '';
      row.dataset.psDone = '';
    });
  }
}, 500);

/* ================== CLASSIFICATION CACHE ================== */
// Keyed by Gmail's data-legacy-message-id. Persists across page loads so
// already-seen emails skip the classifier entirely — no redundant work.
let PS_CACHE = {};
let cacheSaveTimer = null;

try {
  chrome.storage.local.get(['ps_cache'], (res) => {
    PS_CACHE = res.ps_cache || {};
  });
  // If the popup clears the cache, reset psDone so emails get re-classified
  chrome.storage.onChanged.addListener((changes) => {
    if ('ps_cache' in changes) {
      PS_CACHE = changes.ps_cache.newValue || {};
      if (Object.keys(PS_CACHE).length === 0) {
        document.querySelectorAll('tr.zA').forEach(row => { row.dataset.psDone = ""; });
      }
    }
  });
} catch (e) { }

function scheduleCacheSave() {
  clearTimeout(cacheSaveTimer);
  cacheSaveTimer = setTimeout(() => {
    try { chrome.storage.local.set({ ps_cache: PS_CACHE }); } catch (e) { }
  }, 500); // debounce: batch writes within 500ms
}

/* ================== CATEGORIES ================== */
const CATEGORIES = {
  RISKY: { id: 'risky', label: '❗ Risky', class: 'ps-risky' },
  WORK: { id: 'work', label: '⭐ Work', class: 'ps-work' },
  PERSONAL: { id: 'personal', label: '💗 Personal', class: 'ps-personal' },
  UPDATES: { id: 'updates', label: '🔵 Updates', class: 'ps-updates' },
  BROADCAST: { id: 'broadcast', label: '🟡 Broadcast', class: 'ps-broadcast' },
  PROMO: { id: 'promo', label: '⚪ Promo', class: 'ps-promo' },
  GENERAL: { id: 'general', label: '⚫ General', class: 'ps-general' }
};

/* ================== SIGNAL TABLES ================== */

// Four manipulation tactic groups — each fires independently with diminishing returns
const RISK_SIGNAL_GROUPS = {
  urgency: {
    weight: 20,
    keywords: [
      'immediately', 'urgent', 'urgently', 'asap', 'right away', 'right now',
      'act now', 'act immediately', 'time sensitive', 'time-sensitive',
      'expires soon', 'expiring', 'last chance', '24 hours', '48 hours',
      '72 hours', 'today only', 'limited time', 'deadline', 'don\'t delay',
    ],
  },
  socialEngineering: {
    weight: 28,
    keywords: [
      'verify your account', 'confirm your account', 'validate your account',
      'unusual activity', 'suspicious activity', 'suspicious login',
      'unauthorized access', 'unauthorized login', 'security alert',
      'security notice', 'account suspended', 'account locked',
      'account disabled', 'account will be', 'access suspended',
      'we have detected', 'we noticed', 'we have noticed',
      'verify your identity', 'identity verification', 'action required',
      'your account has been', 'unusual sign-in', 'sign-in attempt',
    ],
  },
  credentialRequest: {
    weight: 38,
    keywords: [
      'enter your password', 'provide your password', 'reset your password',
      'update your password', 'confirm your details', 'verify your details',
      'provide your details', 'click to verify', 'click here to confirm',
      'update your payment', 'update your billing', 'update payment method',
      'enter your credit card', 'card details', 'bank details',
      'social security', 'date of birth', 'mother\'s maiden',
    ],
  },
  fearTrigger: {
    weight: 30,
    keywords: [
      'will be terminated', 'will be deleted', 'will be suspended',
      'will be closed', 'failure to respond', 'failure to verify',
      'or your account', 'legal action', 'law enforcement',
      'irs', 'tax refund', 'tax return', 'government refund',
      'you have won', 'you\'ve been selected', 'congratulations you',
      'lottery', 'prize', 'claim your reward', 'inheritance',
      'wire transfer', 'western union',
    ],
  },
};

// URL shorteners — checked in link protection AND as inline text signals
const URL_SHORTENERS = [
  'bit.ly', 'tinyurl.com', 't.co', 'ow.ly', 'goo.gl',
  'short.io', 'rb.gy', 'cutt.ly', 'shorturl.at', 'is.gd',
];

// Lookalike domain character substitutions common in phishing
const LOOKALIKE_PATTERNS = [
  'paypa1', 'g00gle', 'g0ogle', 'amaz0n', 'amaz-on',
  'faceb00k', 'micros0ft', 'appl3', 'netfl1x', 'paypai',
];

// Risky TLDs frequently used in phishing campaigns
const RISKY_TLDS = [
  '.xyz', '.tk', '.ml', '.ga', '.cf', '.gq', '.pw',
  '.top', '.click', '.link', '.work', '.party', '.loan',
];

// Brand name → all legitimate domains for that brand
const BRAND_DOMAINS = {
  paypal: ['paypal.com'],
  google: ['google.com', 'gmail.com', 'googlemail.com', 'google.co.in'],
  apple: ['apple.com', 'icloud.com'],
  amazon: ['amazon.com', 'amazon.in', 'amazon.co.uk', 'amazonaws.com'],
  microsoft: ['microsoft.com', 'live.com', 'outlook.com', 'hotmail.com', 'office.com'],
  facebook: ['facebook.com', 'meta.com', 'fb.com'],
  instagram: ['instagram.com'],
  netflix: ['netflix.com'],
  twitter: ['twitter.com', 'x.com'],
  linkedin: ['linkedin.com', 'licdn.com'],
  dropbox: ['dropbox.com'],
  spotify: ['spotify.com'],
  uber: ['uber.com'],
  coinbase: ['coinbase.com'],
  binance: ['binance.com'],
  fedex: ['fedex.com'],
  ups: ['ups.com'],
  dhl: ['dhl.com'],
  usps: ['usps.com'],
  irs: ['irs.gov'],
};

// Verified senders — being on this list actively reduces risk score
const TRUSTED_DOMAINS = [
  'google.com', 'gmail.com', 'amazon.com', 'microsoft.com', 'apple.com',
  'linkedin.com', 'github.com', 'slack.com', 'notion.so', 'zoom.us',
  'atlassian.com', 'dropbox.com', 'stripe.com', 'sendgrid.net', 'mailchimp.com',
];

// Free/consumer email providers
const FREE_EMAIL_PROVIDERS = [
  'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com',
  'aol.com', 'icloud.com', 'protonmail.com', 'mail.com',
  'ymail.com', 'live.com', 'msn.com',
];

// Bulk sender local-part prefixes
const BULK_SENDER_PREFIXES = [
  'noreply', 'no-reply', 'donotreply', 'do-not-reply', 'mailer',
  'newsletter', 'updates', 'notifications', 'news', 'alerts',
  'support', 'info', 'team', 'hello', 'contact', 'mail',
];

// Dangerous file extensions commonly used in phishing attachments
const RISKY_EXTENSIONS = [
  '.exe', '.scr', '.bat', '.cmd', '.pif', '.vbs', '.vbe',
  '.jse', '.wsf', '.wsh', '.ps1', '.msi', '.msp',
  '.hta', '.cpl', '.inf', '.reg', '.rgs',
  '.docm', '.xlsm', '.pptm',  // macro-enabled Office
  '.iso', '.img',               // disk images
];

// Category positive-evidence signal tables
const CATEGORY_SIGNALS = {
  work: {
    weight: 15,
    keywords: [
      'meeting', 'interview', 'deadline', 'project', 'proposal', 'invoice',
      'contract', 'report', 'presentation', 'schedule', 'agenda', 'conference',
      'webinar', 'collaboration', 'follow up', 'follow-up', 'action item',
      'deliverable', 'milestone', 'performance review', 'feedback',
      'quarterly', 'budget', 'internship', 'offer letter', 'joining',
      'onboarding', 'promotion', 'appraisal', 'resignation', 'hr',
    ],
  },
  updates: {
    weight: 22,
    keywords: [
      'otp', 'one-time password', 'one time password', 'verification code',
      'auth code', 'authentication code', 'order confirmed', 'order shipped',
      'order delivered', 'out for delivery', 'tracking number', 'your receipt',
      'payment received', 'payment confirmed', 'transaction successful',
      'booking confirmed', 'reservation confirmed', 'appointment',
      'subscription renewed', 'renewal', 'bank statement', 'account statement',
      'password changed', 'email changed', 'two-factor', '2fa',
    ],
  },
  promo: {
    weight: 20,
    keywords: [
      'sale', 'discount', 'offer', 'deal', '% off', 'save up to', 'off today',
      'limited offer', 'exclusive deal', 'flash sale', 'clearance',
      'free shipping', 'coupon', 'promo code', 'voucher', 'cashback',
      'reward points', 'special price', 'buy one', 'get one free',
      'shop now', 'grab', 'checkout', 'add to cart',
    ],
  },
  broadcast: {
    weight: 22,
    keywords: [
      'newsletter', 'digest', 'weekly update', 'monthly update', 'roundup',
      'unsubscribe', 'manage preferences', 'email preferences',
      'view in browser', 'view online', 'you\'re receiving this',
      'you are receiving this', 'mailing list', 'subscribed to',
    ],
  },
};

/* ================== RISK ANALYZER ================== */
function analyzeRisk(subject, snippet, email, displayName, attachments = []) {
  const t = (subject + ' ' + snippet).toLowerCase();
  const subj = subject.toLowerCase();
  const e = email.toLowerCase();
  const d = (displayName || '').toLowerCase();
  const senderDomain = e.split('@')[1] || '';
  let score = 0;
  const signals = [];

  // ── 1. Signal group matching with diminishing returns ──
  for (const [groupName, group] of Object.entries(RISK_SIGNAL_GROUPS)) {
    const hits = group.keywords.filter(k => t.includes(k));
    if (hits.length === 0) continue;
    // First hit: full weight. Each additional hit adds half weight (diminishing returns)
    const groupScore = group.weight + (hits.length - 1) * (group.weight * 0.5);
    // Subject-line hits boosted 1.4× — phishing subject lines are more deliberate
    const boost = hits.some(k => subj.includes(k)) ? 1.4 : 1.0;
    score += Math.round(groupScore * boost);
    signals.push(`${groupName}: "${hits.slice(0, 2).join('", "')}"`);
  }

  // ── 2. Brand impersonation ──
  if (d) {
    for (const [brand, legitimateDomains] of Object.entries(BRAND_DOMAINS)) {
      if (d.includes(brand)) {
        const isLegit = legitimateDomains.some(ld => senderDomain.endsWith(ld));
        if (!isLegit) {
          score += 65;
          signals.push(`Brand spoof: "${displayName}" sent from ${senderDomain || 'unknown'}`);
          break;
        }
      }
    }
  }

  // ── 3. Lookalike domain character substitutions ──
  LOOKALIKE_PATTERNS.forEach(p => {
    if (e.includes(p) || t.includes(p)) {
      score += 55; signals.push(`Lookalike domain: "${p}"`);
    }
  });

  // ── 4. Free email provider impersonating a service ──
  if (FREE_EMAIL_PROVIDERS.includes(senderDomain)) {
    const claimsService = ['bank', 'paypal', 'amazon', 'support', 'security',
      'account', 'wallet', 'crypto', 'government', 'tax'].some(
        term => d.includes(term) || subj.includes(term)
      );
    if (claimsService) {
      score += 40; signals.push(`Free email (${senderDomain}) claiming to be a service`);
    }
  }

  // ── 5. Link risk ──
  URL_SHORTENERS.forEach(s => {
    if (t.includes(s)) { score += 22; signals.push(`URL shortener: ${s}`); }
  });
  if (/https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(t)) {
    score += 45; signals.push('Link uses raw IP address');
  }
  RISKY_TLDS.forEach(tld => {
    if (senderDomain.endsWith(tld)) {
      score += 32; signals.push(`Risky sender TLD (${tld})`);
    }
  });

  // ── 6. Multi-group escalation bonus ──
  const activeGroups = Object.keys(RISK_SIGNAL_GROUPS).filter(g =>
    RISK_SIGNAL_GROUPS[g].keywords.some(k => t.includes(k))
  );
  if (activeGroups.length >= 3) {
    score += 20; signals.push('Multiple manipulation tactics detected');
  }

  // ── 7. Attachment risk scoring ──
  if (attachments && attachments.length > 0) {
    const EXECUTABLE_EXTS = ['.exe', '.scr', '.bat', '.cmd', '.pif', '.vbs', '.vbe', '.jse', '.wsf', '.wsh', '.ps1', '.msi', '.hta', '.cpl'];
    const MACRO_EXTS = ['.docm', '.xlsm', '.pptm'];
    const riskyFound = RISKY_EXTENSIONS.filter(ext =>
      attachments.some(a => a.endsWith(ext) || new RegExp('\\' + ext + '(?:[^a-z]|$)', 'i').test(a))
    );
    if (riskyFound.length > 0) {
      const hasExecutable = riskyFound.some(ext => EXECUTABLE_EXTS.includes(ext));
      const hasMacro = riskyFound.some(ext => MACRO_EXTS.includes(ext));
      if (hasExecutable) {
        score += 55; signals.push(`Executable attachment: ${riskyFound.join(', ')}`);
      } else if (hasMacro) {
        score += 40; signals.push(`Macro-enabled attachment: ${riskyFound.join(', ')}`);
      } else {
        score += 20; signals.push(`Suspicious attachment: ${riskyFound.join(', ')}`);
      }
    }
  }

  // ── 8. Trusted sender whitelist — actively reduces score ──
  if (TRUSTED_DOMAINS.some(td => senderDomain.endsWith(td))) {
    score = Math.max(0, score - 45);
  }

  return { score, signals };
}

/* ================== CATEGORY ANALYZER ================== */
function classifyCategory(subject, snippet, email, displayName) {
  const t = (subject + ' ' + snippet).toLowerCase();
  const full = subject + ' ' + snippet;
  const e = email.toLowerCase();
  const senderDomain = e.split('@')[1] || '';
  const senderLocal = e.split('@')[0] || '';
  const isFreeEmail = FREE_EMAIL_PROVIDERS.includes(senderDomain);
  const isBulkSender = BULK_SENDER_PREFIXES.some(p => senderLocal.startsWith(p));

  const scores = { work: 0, personal: 0, updates: 0, promo: 0, broadcast: 0 };
  const reasons = {};

  // ── PERSONAL ──
  if (USER_CONTACTS.includes(e)) {
    scores.personal += 100; reasons.personal = 'Known trusted contact';
  }
  if (/(?:\+?\d{1,3}[\s-]?)?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}/.test(t)) {
    scores.personal += 45; reasons.personal = reasons.personal || 'Phone number in message';
  }
  if (isFreeEmail && !isBulkSender) {
    scores.personal += 30; reasons.personal = reasons.personal || 'Personal email provider';
  }
  if (subject.length < 30 && !isBulkSender) {
    scores.personal += 10; // Short conversational subjects tend to be personal
  }

  // ── WORK ──
  const workHits = CATEGORY_SIGNALS.work.keywords.filter(k => t.includes(k));
  if (workHits.length > 0) {
    scores.work += workHits.length * CATEGORY_SIGNALS.work.weight;
    reasons.work = `Work terms: ${workHits.slice(0, 3).join(', ')}`;
  }
  if (!isFreeEmail && senderDomain) {
    scores.work += 12; reasons.work = reasons.work || `Professional domain (${senderDomain})`;
  }
  if (/^(re|fwd?)\s*:/i.test(subject)) {
    scores.work += 18; reasons.work = reasons.work || 'Reply/forward thread';
  }

  // ── UPDATES ──
  const updateHits = CATEGORY_SIGNALS.updates.keywords.filter(k => t.includes(k));
  if (updateHits.length > 0) {
    scores.updates += updateHits.length * CATEGORY_SIGNALS.updates.weight;
    reasons.updates = `Transactional: ${updateHits.slice(0, 2).join(', ')}`;
  }
  if (/\b\d{4,8}\b/.test(t) && (t.includes('code') || t.includes('otp') || t.includes('pin'))) {
    scores.updates += 45; reasons.updates = 'Numeric verification code';
  }
  if (/\border\s*(#|no\.?|number)?\s*\d{4,}/i.test(full)) {
    scores.updates += 25; reasons.updates = reasons.updates || 'Order reference number';
  }

  // ── PROMO ──
  const promoHits = CATEGORY_SIGNALS.promo.keywords.filter(k => t.includes(k));
  if (promoHits.length > 0) {
    scores.promo += promoHits.length * CATEGORY_SIGNALS.promo.weight;
    reasons.promo = `Promotional: ${promoHits.slice(0, 2).join(', ')}`;
  }
  if (/\d+\s*%\s*(off|discount|save)/i.test(full)) {
    scores.promo += 35; reasons.promo = reasons.promo || 'Discount percentage';
  }
  if (/\$\d+(\.\d{2})?\s*(off|saving)/i.test(t)) {
    scores.promo += 25; reasons.promo = reasons.promo || 'Dollar discount amount';
  }

  // ── BROADCAST ──
  const broadcastHits = CATEGORY_SIGNALS.broadcast.keywords.filter(k => t.includes(k));
  if (broadcastHits.length > 0) {
    scores.broadcast += broadcastHits.length * CATEGORY_SIGNALS.broadcast.weight;
    reasons.broadcast = `Newsletter: ${broadcastHits.slice(0, 2).join(', ')}`;
  }
  if (isBulkSender) {
    scores.broadcast += 25; reasons.broadcast = reasons.broadcast || `Bulk sender (${senderLocal}@)`;
  }

  // ── Pick highest-scoring category ──
  const CAT_MAP = {
    work: CATEGORIES.WORK, personal: CATEGORIES.PERSONAL,
    updates: CATEGORIES.UPDATES, promo: CATEGORIES.PROMO, broadcast: CATEGORIES.BROADCAST,
  };
  const [bestKey, bestScore] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  if (bestScore === 0) {
    return { category: CATEGORIES.GENERAL, reason: 'No strong category signals' };
  }
  return { category: CAT_MAP[bestKey], reason: reasons[bestKey] || bestKey };
}

/* ================== MAIN CLASSIFIER ================== */
// Subject and snippet are passed separately so risk analyzer can weight subject hits higher
function classify(subject, snippet, email, displayName = "", attachments = []) {
  const { score, signals } = analyzeRisk(subject, snippet, email, displayName, attachments);
  if (score >= 60) {
    return { category: CATEGORIES.RISKY, reason: `Risk score ${score} — ${signals.join(' | ')}`, riskScore: score };
  }
  const catResult = classifyCategory(subject, snippet, email, displayName);
  catResult.riskScore = score;
  return catResult;
}



/* ================== BADGE UPDATE ================== */
function updateBadge() {
  try {
    const riskyCount = document.querySelectorAll('tr.zA .ps-risky').length;
    chrome.runtime.sendMessage({ type: 'updateBadge', riskyCount });
  } catch (e) { }
}

/* ================== PROCESS EMAILS ================== */
function processEmails() {
  let rows = document.querySelectorAll("tr.zA");
  if (!rows.length) return;

  // Self-healing: find rows marked as processed but missing a badge.
  // This happens when the extension reloads without a page refresh,
  // or if a previous processing cycle failed silently.
  rows.forEach(row => {
    if (row.dataset.psDone && !row.querySelector('.ps-tag')) {
      delete row.dataset.psDone;
    }
  });

  let data = [];
  let needsProcess = false;

  rows.forEach(row => {
    if (!row.dataset.psDone) {

      // Gmail's stable message ID — used as cache key
      const messageId = row.dataset.legacyMessageId || row.dataset.threadId || null;

      let subjectNode = row.querySelector(".y6");
      let snippetNode = row.querySelector(".y2");
      let senderNode = row.querySelector(".yP, .zF");

      // Guard: Gmail renders rows progressively — if inner elements aren't
      // populated yet, skip this row and let the MutationObserver retry later.
      if (!subjectNode) return; // forEach return = continue

      needsProcess = true;

      let subject = subjectNode?.innerText || "";
      let snippet = snippetNode?.innerText || "";
      let senderEmail = senderNode?.getAttribute("email") || "";
      let senderName = senderNode?.innerText?.trim() || senderEmail;
      let sender = senderEmail || senderName;

      // ── Detect attachment indicators ──
      let attachmentHints = [];
      const rowText = (row.textContent || '').toLowerCase();
      // Gmail attachment chip elements — multiple selectors for resilience
      row.querySelectorAll('.brq, .brd, .aZo, .aQy, .aV3').forEach(chip => {
        const txt = (chip.textContent || chip.title || '').trim().toLowerCase();
        if (txt && /\.\w{2,5}\b/.test(txt)) attachmentHints.push(txt);
      });
      // Check for dangerous file extension patterns in visible row text
      const extRegex = /\b[\w\-]+\.(exe|scr|bat|cmd|pif|vbs|vbe|jse|wsf|wsh|ps1|msi|hta|cpl|docm|xlsm|pptm|iso|img)\b/gi;
      const extMatches = rowText.match(extRegex);
      if (extMatches) extMatches.forEach(m => { attachmentHints.push(m.toLowerCase()); });

      let result;

      // ── Cache hit: skip classifier, restore result from storage ──
      if (messageId && PS_CACHE[messageId]) {
        const cached = PS_CACHE[messageId];
        const cat = Object.values(CATEGORIES).find(c => c.id === cached.categoryId) || CATEGORIES.GENERAL;
        result = { category: cat, reason: cached.reason, riskScore: cached.riskScore || 0 };
      } else {
        // ── Cache miss: classify fresh and persist ──
        result = classify(subject, snippet, sender, senderName, attachmentHints);

        if (messageId) {
          PS_CACHE[messageId] = {
            categoryId: result.category.id,
            reason: result.reason,
            riskScore: result.riskScore || 0,
            subject: subject.slice(0, 100),
            sender: sender.slice(0, 80),
            timestamp: Date.now(),
          };
        }
      }

      // ── First-time sender detection ──
      const senderDomain = sender.split('@')[1] || '';
      const isFirstTimeSender = trackDomain(senderDomain);

      // INSERT BADGE
      if (subjectNode && !subjectNode.querySelector(".ps-tag")) {
        let badge = document.createElement("span");
        badge.innerText = result.category.label;
        badge.className = `ps-tag ${result.category.class}`;
        badge.title = result.reason;
        subjectNode.insertBefore(badge, subjectNode.firstChild);

        // First-time sender badge
        if (isFirstTimeSender && senderDomain) {
          let newBadge = document.createElement('span');
          newBadge.innerText = '🆕 New';
          newBadge.className = 'ps-tag ps-new-sender';
          newBadge.title = `First email from ${senderDomain}`;
          subjectNode.insertBefore(newBadge, badge.nextSibling);
        }
      }

      // RISKY HIGHLIGHT — gated by toggle
      if (result.category.id === "risky" && FEATURES.highlight) {
        row.classList.add("ps-risk-row");
      } else {
        row.classList.remove("ps-risk-row");
      }

      row.dataset.psDone = "true";
      row.dataset.priority = USER_PRIORITY[result.category.id];
    }

    data.push({ node: row, priority: parseInt(row.dataset.priority) || 6 });
  });

  // SORT — CSS order only (no DOM mutation, preserves Gmail's click index map).
  // Only applied in inbox — flex on the shared <tbody> collapses rows in Spam / All Mail.
  let parent = rows[0]?.parentNode;
  if (parent) {
    if (FEATURES.sort && isInboxView()) {
      if (PS_FLEX_CONTAINER && PS_FLEX_CONTAINER !== parent) cleanupFlexContainer();
      PS_FLEX_CONTAINER = parent;
      parent.style.display = 'flex';
      parent.style.flexDirection = 'column';
      parent.style.width = '100%';
      data.forEach(item => { item.node.style.order = item.priority + 1; });
    } else {
      cleanupFlexContainer();
      data.forEach(item => { item.node.style.order = ''; });
    }
  }

  if (needsProcess) {
    updateBadge();
    // Force immediate save — the debounced scheduleCacheSave() can be starved
    // by MutationObserver re-triggering processEmails() within 500ms.
    try { chrome.storage.local.set({ ps_cache: PS_CACHE }); } catch (e) { }
  }
}

/* ================== LINK WARNING OVERLAY ================== */
function getOrCreateOverlay() {
  let existing = document.getElementById('ps-overlay');
  if (existing) return existing;

  let overlay = document.createElement('div');
  overlay.id = 'ps-overlay';
  overlay.innerHTML = `
    <div id="ps-overlay-box">
      <div id="ps-overlay-icon">⚠️</div>
      <h3 id="ps-overlay-title">Suspicious Link Detected</h3>
      <p id="ps-overlay-reason"></p>
      <div id="ps-overlay-url"></div>
      <div id="ps-overlay-actions">
        <button id="ps-overlay-cancel">← Go Back</button>
        <button id="ps-overlay-confirm">Open Anyway</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

function showLinkWarning(url, reason, onConfirm) {
  const overlay = getOrCreateOverlay();
  document.getElementById('ps-overlay-reason').textContent = reason;
  document.getElementById('ps-overlay-url').textContent = url;

  ['ps-overlay-cancel', 'ps-overlay-confirm'].forEach(id => {
    const old = document.getElementById(id);
    const clone = old.cloneNode(true);
    old.replaceWith(clone);
  });

  document.getElementById('ps-overlay-cancel').addEventListener('click', () => {
    overlay.style.display = 'none';
  });
  document.getElementById('ps-overlay-confirm').addEventListener('click', () => {
    overlay.style.display = 'none';
    onConfirm();
  });

  overlay.style.display = 'flex';
}

/* ================== SAFE LINK PROTECTION ================== */
document.addEventListener("click", function (e) {
  if (!FEATURES.link) return;

  // FIX 1: use closest("a") — e.target may be a <span>/<font> nested inside the link
  const link = e.target.closest("a");
  if (!link) return;
  const emailBody = link.closest(".a3s");
  if (!emailBody) return;

  const rawHref = link.href || '';
  if (!rawHref) return;

  // FIX 2: Gmail wraps external links as https://www.google.com/url?q=REAL_URL
  // Decode the wrapper so we're checking the actual destination, not the proxy
  let displayUrl = rawHref;
  try {
    const parsed = new URL(rawHref);
    if (parsed.hostname.includes('google.com') &&
      parsed.pathname === '/url' &&
      parsed.searchParams.has('q')) {
      displayUrl = parsed.searchParams.get('q');
    }
  } catch (_) { }

  const urlLower = displayUrl.toLowerCase();

  let matchedReason = null;
  for (const l of URL_SHORTENERS) {
    if (urlLower.includes(l)) { matchedReason = `Uses URL shortener (${l})`; break; }
  }
  if (!matchedReason && urlLower.startsWith("http://")) {
    matchedReason = "Unencrypted HTTP connection — data sent in plain text";
  }

  if (matchedReason) {
    e.preventDefault();
    e.stopPropagation(); // prevent Gmail's own handler from navigating away
    // Show the decoded real URL in the warning, but open via rawHref so Gmail tracking still works
    showLinkWarning(displayUrl, matchedReason, () => {
      window.open(rawHref, "_blank", "noopener,noreferrer");
    });
  }

}, true); // FIX 3: capture phase — runs before Gmail's bubbling handlers

/* ================== INLINE RISK BANNER & REPLY-TO DETECTION ================== */

let PS_LAST_BANNER_URL = '';

function checkForInlineRiskBanner() {
  const emailBody = document.querySelector('.a3s.aiL');
  if (!emailBody) { PS_LAST_BANNER_URL = ''; return; }

  // Prevent duplicate checks for the same email view
  const currentUrl = window.location.hash;
  if (currentUrl === PS_LAST_BANNER_URL) return;

  // Check if banner already exists
  if (emailBody.parentNode?.querySelector('#ps-inline-risk-banner')) {
    PS_LAST_BANNER_URL = currentUrl;
    return;
  }

  PS_LAST_BANNER_URL = currentUrl;

  // Get subject and sender from the email view header
  const subjectEl = document.querySelector('h2.hP');
  const senderEl = document.querySelector('.gD[email]');
  if (!subjectEl) return;

  const subject = subjectEl.textContent || '';
  const senderMail = senderEl?.getAttribute('email') || '';
  const senderName = senderEl?.getAttribute('name') || senderEl?.textContent || '';
  const bodyText = emailBody.textContent?.slice(0, 500) || '';

  // Run risk analysis on the visible email content
  const { score, signals } = analyzeRisk(subject, bodyText, senderMail, senderName);

  if (score >= 60) {
    const reason = signals.length > 0 ? signals[0] : 'Malicious patterns detected';
    const banner = document.createElement('div');
    banner.id = 'ps-inline-risk-banner';
    banner.innerHTML = `
      <div class="ps-inline-banner-content">
        <span class="ps-inline-banner-icon">⚠️</span>
        <div class="ps-inline-banner-text">
          <strong>PhishSense flagged this email as high risk</strong>
          <span>${escapeHtml(reason)}</span>
        </div>
        <button id="ps-inline-sandbox-btn">🛡️ Open Sandbox</button>
      </div>
    `;
    emailBody.parentNode.insertBefore(banner, emailBody);

    document.getElementById('ps-inline-sandbox-btn')?.addEventListener('click', () => {
      openSandboxView(subject, emailBody);
    });
  }

  // ── Reply-To mismatch detection (independent of risk level) ──
  checkReplyToMismatch(emailBody);
}

function checkReplyToMismatch(emailBody) {
  if (emailBody.parentNode?.querySelector('#ps-reply-mismatch-banner')) return;

  const senderEl = document.querySelector('.gD[email]');
  if (!senderEl) return;

  const fromEmail = (senderEl.getAttribute('email') || '').toLowerCase();
  const fromDomain = fromEmail.split('@')[1] || '';
  if (!fromDomain) return;

  // Search for reply-to info in Gmail's header area
  const headerAreas = document.querySelectorAll('.ha, .gE, .ajv');
  for (const area of headerAreas) {
    const text = area.innerText || '';
    const match = text.match(/reply[\s\-]*to[:\s]+<?([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})>?/i);
    if (!match) continue;

    const replyToEmail = match[1].toLowerCase();
    const replyToDomain = replyToEmail.split('@')[1] || '';

    if (replyToDomain && replyToDomain !== fromDomain) {
      const mismatchBanner = document.createElement('div');
      mismatchBanner.id = 'ps-reply-mismatch-banner';
      mismatchBanner.innerHTML = `
        <div class="ps-mismatch-content">
          <span class="ps-mismatch-icon">🔀</span>
          <div class="ps-mismatch-text">
            <strong>Reply-To Mismatch Detected</strong>
            <span>From: <em>${escapeHtml(fromDomain)}</em> → Replies go to: <em>${escapeHtml(replyToDomain)}</em></span>
          </div>
        </div>
      `;
      emailBody.parentNode.insertBefore(mismatchBanner, emailBody);
      break;
    }
  }
}

/* ================== RISKY EMAIL THREAT INTERCEPTION ================== */

function getOrCreateThreatModal() {
  let existing = document.getElementById('ps-threat-modal');
  if (existing) return existing;

  let modal = document.createElement('div');
  modal.id = 'ps-threat-modal';
  modal.innerHTML = `
    <div id="ps-threat-box">
      <div id="ps-threat-header">
        <span class="threat-icon">⚠️</span>
        <h3>High Risk Threat Detected</h3>
        <div id="ps-threat-score-badge">—</div>
      </div>
      <div id="ps-threat-confidence">
        <div id="ps-threat-confidence-bar"><div id="ps-threat-confidence-fill"></div></div>
        <span id="ps-threat-confidence-label"></span>
      </div>
      <p id="ps-threat-desc">
        PhishSense intercepted this action because the email contains <strong>malicious patterns</strong>.
      </p>
      <div id="ps-explainability">
        <p id="ps-explainability-title">Explainability Output:</p>
        <ul id="ps-explainability-list"></ul>
      </div>
      <p id="ps-threat-question">
        Do you want to preview the text safely without executing trackers, or proceed at your own risk?
      </p>
      <div id="ps-threat-actions">
        <button id="ps-threat-sandbox-btn">
          <span class="shield-icon">🛡️</span> Safe Sandbox View
        </button>
        <button id="ps-threat-proceed-btn">Proceed anyway</button>
        <button id="ps-threat-cancel-btn">Cancel</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

function getOrCreateSandboxOverlay() {
  let existing = document.getElementById('ps-sandbox-overlay');
  if (existing) return existing;

  let overlay = document.createElement('div');
  overlay.id = 'ps-sandbox-overlay';
  overlay.innerHTML = `
    <div id="ps-sandbox-header">
      <div id="ps-sandbox-header-left">
        <h3 id="ps-sandbox-title">
          <span class="sandbox-shield">🛡️</span> Safe Sandbox View
        </h3>
        <div id="ps-sandbox-badges">
          <span>Scripts disabled.</span>
          <span>Trackers disabled.</span>
          <span>Images blocked.</span>
        </div>
      </div>
      <button id="ps-sandbox-close-btn">✕ Close Sandbox</button>
    </div>
    <div id="ps-sandbox-content">
      <div id="ps-sandbox-subject"></div>
      <div id="ps-sandbox-body"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.querySelector('#ps-sandbox-close-btn').addEventListener('click', () => {
    overlay.style.display = 'none';
  });

  return overlay;
}

/**
 * Parse the classifier's reason string into structured explainability items.
 * The reason format is: "Risk score 123 — signal1: "match1", "match2" | signal2: "match3""
 */
function parseSignalsForExplainability(reason) {
  const items = [];
  if (!reason) return items;

  // Strip the "Risk score NNN — " prefix
  let signalsPart = reason.replace(/^Risk score \d+\s*—\s*/, '');

  // Split by pipe delimiter
  const segments = signalsPart.split(/\s*\|\s*/);

  for (const seg of segments) {
    // Each segment looks like: groupName: "keyword1", "keyword2"
    const colonIdx = seg.indexOf(':');
    if (colonIdx === -1) {
      items.push({ category: seg.trim(), matches: [] });
      continue;
    }

    const category = seg.slice(0, colonIdx).trim();
    const matchesPart = seg.slice(colonIdx + 1).trim();

    // Extract quoted matches
    const matches = [];
    const quoteRegex = /"([^"]+)"/g;
    let m;
    while ((m = quoteRegex.exec(matchesPart)) !== null) {
      matches.push(m[1]);
    }

    // If no quotes, use the raw match text
    if (matches.length === 0 && matchesPart) {
      matches.push(matchesPart);
    }

    // Map internal group names to human-readable labels
    const labelMap = {
      'urgency': 'Pressure Tactic / Urgency Analysis',
      'socialEngineering': 'Social Engineering / Identity Spoofing',
      'credentialRequest': 'Credential / Data Harvesting',
      'fearTrigger': 'Fear & Reward Manipulation',
      'Brand spoof': 'Brand Impersonation',
      'Lookalike domain': 'Lookalike Domain Detection',
      'Free email': 'Free Email Impersonation',
      'URL shortener': 'Suspicious URL Shortener',
      'Link uses raw IP address': 'Suspicious Link Detection',
      'Risky sender TLD': 'Risky Domain Extension',
      'Multiple manipulation tactics detected': 'Multi-Vector Attack',
    };

    const displayCategory = labelMap[category] || category;

    for (const match of matches) {
      items.push({ category: displayCategory, matches: [match] });
    }
  }

  return items;
}

/**
 * Show the threat modal for a risky email.
 * @param {Object} emailData - { subject, sender, reason, messageId, rowElement }
 */
function showThreatModal(emailData) {
  const modal = getOrCreateThreatModal();
  const list = document.getElementById('ps-explainability-list');

  // ── Extract and display confidence score ──
  const scoreMatch = emailData.reason.match(/^Risk score (\d+)/);
  const riskScore = scoreMatch ? parseInt(scoreMatch[1]) : 0;
  const confidence = Math.min(100, Math.round(riskScore * 100 / 150));
  const confLevel = confidence >= 80 ? 'Critical' : confidence >= 60 ? 'High' : confidence >= 40 ? 'Moderate' : 'Low';
  const confClass = confidence >= 80 ? 'critical' : confidence >= 60 ? 'high' : 'moderate';

  document.getElementById('ps-threat-score-badge').textContent = `Score: ${riskScore}`;
  document.getElementById('ps-threat-score-badge').className = `ps-score-${confClass}`;

  const fill = document.getElementById('ps-threat-confidence-fill');
  fill.style.width = `${confidence}%`;
  fill.className = `ps-fill-${confClass}`;

  document.getElementById('ps-threat-confidence-label').textContent = `${confLevel} Confidence — ${confidence}%`;

  // Parse signals into explainability items
  const items = parseSignalsForExplainability(emailData.reason);
  list.innerHTML = '';

  if (items.length === 0) {
    list.innerHTML = '<li>Malicious patterns detected in email content.</li>';
  } else {
    items.forEach(item => {
      const li = document.createElement('li');
      const matchText = item.matches.length > 0 ? `: '${item.matches.join("', '")}'` : '';
      li.innerHTML = `<span class="signal-category">${item.category}</span><span class="signal-match">${matchText}</span>`;
      list.appendChild(li);
    });
  }

  // Clean up old event listeners by cloning buttons
  ['ps-threat-sandbox-btn', 'ps-threat-proceed-btn', 'ps-threat-cancel-btn'].forEach(id => {
    const old = document.getElementById(id);
    const clone = old.cloneNode(true);
    old.replaceWith(clone);
  });

  // Cancel — just close the modal, go back to inbox
  document.getElementById('ps-threat-cancel-btn').addEventListener('click', () => {
    modal.style.display = 'none';
  });

  // Proceed anyway — close modal and let Gmail handle the click naturally
  document.getElementById('ps-threat-proceed-btn').addEventListener('click', () => {
    modal.style.display = 'none';
    // Programmatically click the row with our intercept flag disabled
    if (emailData.rowElement) {
      emailData.rowElement.dataset.psAllowOpen = 'true';
      emailData.rowElement.click();
      // Clean up the flag after a short delay
      setTimeout(() => { delete emailData.rowElement.dataset.psAllowOpen; }, 500);
    }
  });

  // Safe Sandbox View — close modal, wait for email body to render, then show sandbox
  document.getElementById('ps-threat-sandbox-btn').addEventListener('click', () => {
    modal.style.display = 'none';
    // Let Gmail navigate to the email
    if (emailData.rowElement) {
      emailData.rowElement.dataset.psAllowOpen = 'true';
      emailData.rowElement.click();
      setTimeout(() => { delete emailData.rowElement.dataset.psAllowOpen; }, 500);
    }
    // Wait for Gmail to load the email body, then capture and show in sandbox
    waitForEmailBody(emailData.subject);
  });

  modal.style.display = 'flex';
}

/**
 * Wait for Gmail to render the email body (.a3s), then open it in sandbox view.
 */
function waitForEmailBody(subject) {
  const MAX_WAIT = 30;
  const INTERVAL_MS = 300;
  let attempts = 0;

  const poller = setInterval(() => {
    attempts++;
    const emailBody = document.querySelector('.a3s.aiL');
    if (emailBody) {
      clearInterval(poller);
      openSandboxView(subject, emailBody);
    } else if (attempts >= MAX_WAIT) {
      clearInterval(poller);
      console.warn('PhishSense: Could not find email body for sandbox view.');
    }
  }, INTERVAL_MS);
}

/**
 * Open the sandbox view overlay with sanitized email content.
 */
function openSandboxView(subject, emailBodyElement) {
  const overlay = getOrCreateSandboxOverlay();

  // Set subject
  const subjectEl = document.getElementById('ps-sandbox-subject');
  subjectEl.innerHTML = `<span class="risk-flag">❗</span> <strong>Subject:</strong>&nbsp; ${escapeHtml(subject)}`;

  // Clone the email body and sanitize it for sandbox display
  const bodyClone = emailBodyElement.cloneNode(true);

  // Remove all scripts
  bodyClone.querySelectorAll('script').forEach(s => s.remove());

  // Remove tracking pixels and images
  bodyClone.querySelectorAll('img').forEach(img => img.remove());

  // Remove iframes
  bodyClone.querySelectorAll('iframe').forEach(f => f.remove());

  // Disable all links (set href to # and add visual indicator)
  bodyClone.querySelectorAll('a').forEach(link => {
    link.removeAttribute('href');
    link.removeAttribute('onclick');
    link.style.pointerEvents = 'none';
  });

  // Remove style tags (could contain tracking)
  bodyClone.querySelectorAll('style').forEach(s => s.remove());

  // Remove event handler attributes from all elements
  bodyClone.querySelectorAll('*').forEach(el => {
    const attrs = Array.from(el.attributes);
    attrs.forEach(attr => {
      if (attr.name.startsWith('on')) {
        el.removeAttribute(attr.name);
      }
    });
  });

  // Remove forms
  bodyClone.querySelectorAll('form').forEach(f => {
    // Keep the text content but remove the form functionality
    const div = document.createElement('div');
    div.innerHTML = f.innerHTML;
    f.replaceWith(div);
  });

  // Set cleaned content
  const sandboxBody = document.getElementById('ps-sandbox-body');
  sandboxBody.innerHTML = '';
  sandboxBody.appendChild(bodyClone);

  overlay.style.display = 'block';
}

/**
 * Simple HTML escape to prevent XSS in subject display.
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Intercept clicks on risky email rows in the inbox.
 * When a row with a risky badge is clicked, prevent Gmail from opening
 * the email and show the threat warning modal instead.
 */
document.addEventListener('click', function (e) {
  const row = e.target.closest('tr.zA');
  if (!row) return;

  // If we've set the allow flag (from "Proceed anyway" or "Sandbox"), let it through
  if (row.dataset.psAllowOpen === 'true') return;

  // Check if this row has a risky badge
  const riskyBadge = row.querySelector('.ps-risky');
  if (!riskyBadge) return;

  // This is a risky email — intercept the click
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();

  // Gather email data
  const subjectNode = row.querySelector('.y6');
  const senderNode = row.querySelector('.yP, .zF');
  const messageId = row.dataset.legacyMessageId || row.dataset.threadId || null;

  const subject = subjectNode?.innerText?.replace(/^❗ Risky\s*/, '') || '(unknown subject)';
  const sender = senderNode?.getAttribute('email') || senderNode?.innerText || '(unknown sender)';

  // Look up cached reason
  let reason = '';
  if (messageId && PS_CACHE[messageId]) {
    reason = PS_CACHE[messageId].reason || '';
  } else if (riskyBadge.title) {
    reason = riskyBadge.title;
  }

  showThreatModal({
    subject,
    sender,
    reason,
    messageId,
    rowElement: row,
  });

}, true); // capture phase — intercept before Gmail's handlers

/* ================== OBSERVER ================== */
function initObserver() {
  processEmails();
  const observer = new MutationObserver(() => {
    processEmails();
    checkForInlineRiskBanner();
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

/* ================== INIT — POLLING (NEW 🔥) ================== */
// Instead of a blind 2-second delay, poll every 300ms until Gmail's email rows
// appear in the DOM (or give up after 6 seconds). Works across fast and slow loads.
(function waitForGmail() {
  const MAX_ATTEMPTS = 20;
  const INTERVAL_MS = 300;
  let attempts = 0;

  const poll = setInterval(() => {
    attempts++;
    if (document.querySelector('tr.zA')) {
      clearInterval(poll);
      console.log(`PhishSense: rows found after ${attempts * INTERVAL_MS}ms — starting.`);
      initObserver();
    } else if (attempts >= MAX_ATTEMPTS) {
      clearInterval(poll);
      console.warn(`PhishSense: no rows found after ${MAX_ATTEMPTS * INTERVAL_MS}ms. Will retry on next DOM change.`);
      // Fall back: observe anyway — MutationObserver will fire when rows load
      const fallback = new MutationObserver(() => {
        if (document.querySelector('tr.zA')) {
          fallback.disconnect();
          initObserver();
        }
      });
      fallback.observe(document.body, { childList: true, subtree: true });
    }
  }, INTERVAL_MS);
})();
