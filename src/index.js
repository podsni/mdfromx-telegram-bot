import "dotenv/config";
import { Bot, InputFile } from "grammy";
import { parseInput, filenameForJob } from "./parse.js";
import { createClient, MdFromXError } from "./mdfromx.js";
import { TELEGRAM_TEXT_LIMIT, splitTelegramMessage, withPartLabels } from "./split.js";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error("TELEGRAM_BOT_TOKEN belum di-set. Salin .env.example ke .env lalu isi token dari @BotFather.");
  process.exit(1);
}

const bot = new Bot(token);
const mdfromx = createClient();

const START_TEXT = `Halo! Saya bot ekstraksi X (Twitter) ke Markdown.

Kirim tautan postingan, profil, atau pencarian — saya akan mengambil isinya lewat x.md (mdfromx.com) dan mengirimkannya sebagai Markdown.

Contoh:
• https://x.com/username/status/123456
• https://x.com/username
• @username
• /search typescript

Tidak perlu API key mdfromx. Layanan ini gratis dan hanya membaca konten publik.

Ketik /help untuk panduan lengkap.`;

const HELP_TEXT = `Panduan bot mdfromx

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

bot.command("start", async (ctx) => {
  await ctx.reply(START_TEXT);
});

bot.command("help", async (ctx) => {
  await ctx.reply(HELP_TEXT);
});

bot.command("search", async (ctx) => {
  await handleText(ctx, ctx.message?.text ?? "");
});

bot.command("profile", async (ctx) => {
  await handleText(ctx, ctx.message?.text ?? "");
});

bot.on("message:text", async (ctx) => {
  const text = ctx.message.text;
  if (text.startsWith("/")) return;
  await handleText(ctx, text);
});

async function handleText(ctx, text) {
  const parsed = parseInput(text);
  if (parsed.error) {
    await ctx.reply(errorToUser(parsed.error));
    return;
  }

  const status = await ctx.reply("Sedang mengekstrak…");

  try {
    for (const job of parsed.jobs) {
      const result = await mdfromx.extract(job);
      await sendMarkdown(ctx, result.job, result.markdown);
    }
  } catch (err) {
    await ctx.reply(formatFailure(err));
  } finally {
    try {
      await ctx.api.deleteMessage(ctx.chat.id, status.message_id);
    } catch {
      // ignore: status message may already be gone
    }
  }
}

async function sendMarkdown(ctx, job, markdown) {
  const body = markdown?.trim() ? markdown : "(Tidak ada isi Markdown yang dikembalikan.)";
  const parts = withPartLabels(splitTelegramMessage(body));
  const long = body.length > TELEGRAM_TEXT_LIMIT;

  if (long) {
    const filename = filenameForJob(job, body);
    await ctx.replyWithDocument(new InputFile(Buffer.from(body, "utf8"), filename), {
      caption: "Hasil ekstraksi (berkas Markdown)",
    });
  }

  for (const part of parts) {
    // Kirim sebagai teks biasa. Markdown X sering berisi karakter khusus
    // yang merusak parse mode Telegram.
    await ctx.reply(part);
  }
}

function errorToUser(code) {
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

function formatFailure(err) {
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

bot.catch((err) => {
  console.error("Bot error:", err.error ?? err);
});

bot.start({
  onStart: (info) => {
    console.log(`Bot @${info.username} siap (id ${info.id}). Menunggu pesan…`);
  },
});

function shutdown(signal) {
  console.log(`Menerima ${signal}, menghentikan bot…`);
  bot.stop().finally(() => process.exit(0));
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
