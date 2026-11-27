/** Telegram text message limit. Leave a small margin for part prefixes. */
export const TELEGRAM_TEXT_LIMIT = 4096;
export const SAFE_TEXT_LIMIT = 4000;

/**
 * Split text into chunks that fit in a Telegram message.
 * Prefers breaking on newlines, then spaces.
 */
export function splitTelegramMessage(text, limit = SAFE_TEXT_LIMIT) {
  const value = String(text ?? "");
  if (value.length === 0) return [value];
  if (value.length <= limit) return [value];

  const parts = [];
  let remaining = value;
  while (remaining.length > limit) {
    let cut = remaining.lastIndexOf("\n", limit);
    if (cut < limit * 0.5) {
      cut = remaining.lastIndexOf(" ", limit);
    }
    if (cut < limit * 0.5) cut = limit;
    parts.push(remaining.slice(0, cut).replace(/\s+$/g, ""));
    remaining = remaining.slice(cut).replace(/^\s+/g, "");
  }
  if (remaining.length > 0) parts.push(remaining);
  return parts;
}

export function withPartLabels(parts) {
  if (parts.length <= 1) return parts;
  const total = parts.length;
  return parts.map((part, index) => {
    const prefix = `(${index + 1}/${total})\n`;
    const budget = TELEGRAM_TEXT_LIMIT - prefix.length;
    return prefix + (part.length > budget ? part.slice(0, budget) : part);
  });
}
