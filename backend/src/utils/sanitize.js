/**
 * XSS hardening for free-text fields (SRS NFR-02). The React client also escapes
 * all output, so this is defence in depth: HTML tags and control characters are
 * removed before anything is stored.
 */
function sanitizeText(input) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ') // drop whole script/style blocks
    .replace(/<\/?[a-z!][^>]*>/gi, ' ') // drop any remaining tags
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') // control characters
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = { sanitizeText };
