// Zero-dependency Security Utilities: HTML Sanitizer, CSV Formula Guard, Validation & Rate Limiter

const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'mark', 'small', 'sub', 'sup',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
  'a', 'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'div', 'span'
]);

const VOID_TAGS = new Set(['br', 'hr', 'img']);

const ALLOWED_ATTRS = {
  '*': new Set(['class']),
  a: new Set(['href', 'title', 'target', 'rel']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading']),
  th: new Set(['colspan', 'rowspan']),
  td: new Set(['colspan', 'rowspan'])
};

function isSafeUrl(raw, { allowRelative = true, allowMailTel = false } = {}) {
  const val = String(raw || '').trim().replace(/[\u0000-\u001F\u007F]+/g, '');
  if (!val) return false;
  // Block protocol-relative URLs (//evil.com)
  if (val.startsWith('//')) return false;
  if (allowRelative && (val.startsWith('/') || val.startsWith('#') || val.startsWith('assets/') || val.startsWith('uploads/'))) {
    return true;
  }
  const lower = val.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) return true;
  if (allowMailTel && (lower.startsWith('mailto:') || lower.startsWith('tel:'))) return true;
  return false;
}

function escapeAttr(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeHtml(input) {
  if (input == null) return '';
  let html = String(input);
  if (!html.trim()) return '';

  // 1. Remove dangerous paired blocks completely (including their inner content)
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<\s*(script|style|iframe|object|embed|svg|math|noscript|template|form|textarea|select|option|button)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  html = html.replace(/<\s*(script|style|iframe|object|embed|svg|math|input|meta|link|base|form|button)\b[^>]*\/?>/gi, '');

  // 2. Filter all remaining tags against allowlist & clean attributes
  return html.replace(/<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g, (_full, closing, rawTag, rawAttrs) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (closing) {
      return VOID_TAGS.has(tag) ? '' : `</${tag}>`;
    }

    const tagAllowed = ALLOWED_ATTRS[tag] || new Set();
    const globalAllowed = ALLOWED_ATTRS['*'];
    const kept = [];
    let hasBlankTarget = false;
    let hasRel = false;

    const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let match;
    while ((match = attrRegex.exec(rawAttrs)) !== null) {
      const name = match[1].toLowerCase();
      const val = match[2] ?? match[3] ?? match[4] ?? '';

      if (name.startsWith('on') || name === 'style' || name === 'srcdoc') continue;
      if (!tagAllowed.has(name) && !globalAllowed.has(name)) continue;

      if (name === 'href') {
        if (!isSafeUrl(val, { allowRelative: true, allowMailTel: true })) continue;
        kept.push(`href="${escapeAttr(val.trim())}"`);
      } else if (name === 'src') {
        if (!isSafeUrl(val, { allowRelative: true, allowMailTel: false })) continue;
        kept.push(`src="${escapeAttr(val.trim())}"`);
      } else if (name === 'target') {
        if (val === '_blank' || val === '_self') {
          if (val === '_blank') hasBlankTarget = true;
          kept.push(`target="${val}"`);
        }
      } else if (name === 'rel') {
        hasRel = true;
        kept.push(`rel="${escapeAttr(val.trim())}"`);
      } else if (name === 'class') {
        const cleanCls = val.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim();
        if (cleanCls) kept.push(`class="${cleanCls}"`);
      } else if (name === 'colspan' || name === 'rowspan' || name === 'width' || name === 'height') {
        const num = String(val).replace(/[^0-9]/g, '');
        if (num) kept.push(`${name}="${num}"`);
      } else if (name === 'loading') {
        if (val === 'lazy' || val === 'eager') kept.push(`loading="${val}"`);
      } else {
        kept.push(`${name}="${escapeAttr(val)}"`);
      }
    }

    if (tag === 'a' && hasBlankTarget && !hasRel) {
      kept.push('rel="noopener noreferrer"');
    }

    const attrStr = kept.length ? ' ' + kept.join(' ') : '';
    return VOID_TAGS.has(tag) ? `<${tag}${attrStr} />` : `<${tag}${attrStr}>`;
  });
}

// Guard against CSV/Excel Formula Injection (=, +, -, @, tab, CR)
function sanitizeCsvCell(value) {
  let s = String(value == null ? '' : value);
  if (/^[\t\r]*[=+\-@]/.test(s)) {
    s = "'" + s;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

function validatePhone(phone) {
  const s = String(phone || '').trim();
  if (!/^[\d\s.+\-()]{8,22}$/.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

function validateEmail(email) {
  const s = String(email || '').trim();
  if (!s) return true; // Optional
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 180;
}

function createRateLimiter({ windowMs = 60_000, max = 30, message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.', keyFn = null } = {}) {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of hits.entries()) {
      if (entry.resetAt <= now) hits.delete(k);
    }
  }, Math.max(30_000, windowMs));
  if (typeof cleanup.unref === 'function') cleanup.unref();

  return function rateLimitMiddleware(req, res, next) {
    if (process.env.DISABLE_RATE_LIMIT === '1') return next();

    const now = Date.now();
    const key = keyFn ? keyFn(req) : (req.ip || req.socket?.remoteAddress || 'unknown');
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      return res.status(429).json({ error: message });
    }
    next();
  };
}

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

module.exports = {
  sanitizeHtml,
  sanitizeCsvCell,
  validatePhone,
  validateEmail,
  createRateLimiter,
  securityHeaders
};
