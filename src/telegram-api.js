const API = "https://api.telegram.org";

export function telegramApi(token) {
  const base = `${API}/bot${token}`;

  async function call(method, payload, { form = false } = {}) {
    const url = `${base}/${method}`;
    const res = form
      ? await fetch(url, { method: "POST", body: payload })
      : await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const description = data.description || `Telegram ${method} failed (${res.status})`;
      const error = new Error(description);
      error.status = res.status;
      error.payload = data;
      throw error;
    }
    return data.result;
  }

  return {
    call,
    sendMessage(chatId, text, extra = {}) {
      return call("sendMessage", { chat_id: chatId, text, ...extra });
    },
    deleteMessage(chatId, messageId) {
      return call("deleteMessage", { chat_id: chatId, message_id: messageId }).catch(() => {});
    },
    async sendDocument(chatId, { filename, bytes, contentType, caption }) {
      const form = new FormData();
      form.append("chat_id", String(chatId));
      if (caption) form.append("caption", caption);
      form.append(
        "document",
        new Blob([bytes], { type: contentType || "text/markdown; charset=utf-8" }),
        filename,
      );
      return call("sendDocument", form, { form: true });
    },
  };
}

/** Constant-time-ish comparison for the webhook secret header. */
export function secretMatches(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(provided);
  const b = encoder.encode(expected);
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}
