import { createClient } from "./mdfromx.js";
import { telegramApi, secretMatches } from "./telegram-api.js";
import { handleUpdate } from "./handle-update.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json({ ok: true, service: "mdfromx-telegram-bot", mode: "webhook" });
    }

    if (request.method === "POST" && url.pathname === "/webhook") {
      const expected = env.TELEGRAM_WEBHOOK_SECRET;
      const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
      if (!expected || !secretMatches(provided, expected)) {
        return json({ ok: false, error: "unauthorized" }, 403);
      }

      const token = env.TELEGRAM_BOT_TOKEN;
      if (!token) {
        return json({ ok: false, error: "bot token missing" }, 500);
      }

      let update;
      try {
        update = await request.json();
      } catch {
        return json({ ok: false, error: "invalid json" }, 400);
      }

      const telegram = telegramApi(token);
      const mdfromx = createClient({
        baseUrl: env.MDFROMX_BASE_URL || "https://mdfromx.com",
        apiKey: env.MDFROMX_API_KEY || "",
      });

      ctx.waitUntil(
        handleUpdate(update, { telegram, mdfromx }).catch((err) => {
          console.error("handleUpdate failed", err);
        }),
      );
      return json({ ok: true });
    }

    return json({ ok: false, error: "not found" }, 404);
  },
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
