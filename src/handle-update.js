import { parseInput, filenameForJob } from "./parse.js";
import { createClient, MdFromXError } from "./mdfromx.js";
import { TELEGRAM_TEXT_LIMIT, splitTelegramMessage, withPartLabels } from "./split.js";

export const START_TEXT = `Halo! Saya bot ekstraksi X (Twitter) ke Markdown.

Kirim tautan postingan, profil, atau pencarian — saya akan mengambil isinya lewat x.md (mdfromx.com) dan mengirimkannya sebagai Markdown.

Contoh:
• https://x.com/username/status/123456
• https://x.com/username
• @username
• /search typescript

Tidak perlu API key mdfromx. Layanan ini gratis dan hanya membaca konten publik.

Ketik /help untuk panduan lengkap.`;

export const HELP_TEXT = `Panduan bot mdfromx

Yang bisa dikirim:
• Tautan postingan x.com / twitter.com / t.co
• Tautan profil, pengikut, atau yang diikuti
• Tautan pencarian (x.com/search?q=…)
• @username atau /profile username
• /search kata kunci   (contoh: /search from:vercel release)

Hasil:
• Teks Markdown dikirim di chat
• Jika lebih dari 4096 karakter (batas Telegram), teks dipecah jadi beberapa pesan dan juga dikirim sebagai berkas .md

Catatan:
• Hanya konten publik. Postingan privat, dilindungi, atau dihapus tidak bisa diambil.
• Thread postingan diambil secara default (induk, rangkaian penulis, dan balasan teratas).
• Pencarian punya kuota lebih ketat: 5 permintaan uncached per menit per IP tanpa API key.

Perintah:
/start — pengantar
/help — bantuan ini
/search <kata kunci> — cari postingan publik
/profile <username> — baca profil dan postingan terbaru`;

export function commandName(text) {
  const match = String(text || "").match(/^\/([A-Za-z0-9_]+)(?:@\w+)?(?:\s|$)/);
  return match ? match[1].toLowerCase() : null;
}

export function errorToUser(code) {
  switch (code) {
    case "empty":
      return "Kirim tautan X (Twitter), @username, atau /search kata kunci.";
    case "missing_search_query":
      return "Tambahkan kata kunci setelah /search. Contoh: /search typescript";
    case "missing_handle":
      return "Tambahkan username setelah /profile. Contoh: /profile vercel";
    case "unsupported_host":
      return "Saya hanya bisa mengekstrak tautan X (Twitter): x.com, twitter.com, atau t.co.";
    case "unsupported_path":
    case "unsupported_input":
      return "Saya tidak mengenali itu sebagai tautan postingan, profil, atau pencarian X.\n\nKirim misalnya:\nhttps://x.com/username/status/123\natau ketik /help.";
    case "invalid_url":
      return "Tautan itu tidak valid. Periksa lagi lalu kirim ulang.";
    default:
      return "Saya tidak bisa memproses pesan itu. Ketik /help untuk panduan.";
  }
}

export function formatFailure(err) {
  if (err instanceof MdFromXError) {
    const lines = ["Gagal mengekstrak konten."];
    if (err.detail) lines.push(err.detail);
    if (err.resolution) lines.push(err.resolution);
    if (err.status === 429) {
      const wait = Number.isFinite(err.retryAfter) ? err.retryAfter : 60;
      lines.push(`Batas permintaan tercapai. Coba lagi dalam ${wait} detik.`);
    }
    if (err.status === 404) {
      lines.push("Konten mungkin privat, dilindungi, dihapus, atau tidak ditemukan.");
    }
    return lines.join("\n");
  }
  if (err?.name === "TimeoutError" || err?.name === "AbortError") {
    return "Permintaan ke mdfromx habis waktu. Coba lagi beberapa saat lagi.";
  }
  console.error(err);
  return "Terjadi kesalahan tak terduga saat mengekstrak. Coba lagi nanti.";
}

export async function handleUpdate(update, { telegram, mdfromx }) {
  const message = update.message;
  const text = message?.text;
  const chatId = message?.chat?.id;
  if (!text || chatId == null) return;

  const command = commandName(text);
  if (command === "start") {
    await telegram.sendMessage(chatId, START_TEXT);
    return;
  }
  if (command === "help") {
    await telegram.sendMessage(chatId, HELP_TEXT);
    return;
  }
  if (command && !["search", "profile"].includes(command)) {
    return;
  }

  const parsed = parseInput(text);
  if (parsed.error) {
    await telegram.sendMessage(chatId, errorToUser(parsed.error));
    return;
  }

  const status = await telegram.sendMessage(chatId, "Sedang mengekstrak…");
  try {
    for (const job of parsed.jobs) {
      const result = await mdfromx.extract(job);
      await sendMarkdown(telegram, chatId, result.job, result.markdown);
    }
  } catch (err) {
    await telegram.sendMessage(chatId, formatFailure(err));
  } finally {
    if (status?.message_id) {
      await telegram.deleteMessage(chatId, status.message_id);
    }
  }
}

async function sendMarkdown(telegram, chatId, job, markdown) {
  const body = markdown?.trim() ? markdown : "(Tidak ada isi Markdown yang dikembalikan.)";
  const parts = withPartLabels(splitTelegramMessage(body));
  const long = body.length > TELEGRAM_TEXT_LIMIT;

  if (long) {
    const filename = filenameForJob(job, body);
    await telegram.sendDocument(chatId, {
      filename,
      bytes: new TextEncoder().encode(body),
      caption: "Hasil ekstraksi (berkas Markdown)",
    });
  }

  for (const part of parts) {
    await telegram.sendMessage(chatId, part);
  }
}

export function createMdFromXFromEnv(env) {
  return createClient({
    baseUrl: env.MDFROMX_BASE_URL || "https://mdfromx.com",
    apiKey: env.MDFROMX_API_KEY || "",
  });
}
