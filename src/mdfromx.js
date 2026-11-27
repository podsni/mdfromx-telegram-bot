const DEFAULT_BASE = "https://mdfromx.com";
const USER_AGENT = "mdfromx-telegram-bot/1.0";
const TIMEOUT_MS = 45_000;

export class MdFromXError extends Error {
  constructor({ status, code, detail, resolution, retryAfter }) {
    super(detail || code || `mdfromx error ${status}`);
    this.name = "MdFromXError";
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.resolution = resolution;
    this.retryAfter = retryAfter;
  }
}

export function createClient({
  baseUrl = process.env.MDFROMX_BASE_URL || DEFAULT_BASE,
  apiKey = process.env.MDFROMX_API_KEY || "",
} = {}) {
  let activeKey = (apiKey || "").trim();
  let droppedInvalidKey = false;

  async function request(pathWithQuery, { retriedWithoutKey = false } = {}) {
    const url = new URL(pathWithQuery, baseUrl);
    if (!url.searchParams.has("format")) {
      url.searchParams.set("format", "markdown");
    }

    const headers = {
      Accept: "text/markdown",
      "User-Agent": USER_AGENT,
    };
    if (activeKey) {
      headers.Authorization = `Bearer ${activeKey}`;
    }

    const res = await fetch(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });

    const retryAfterRaw = res.headers.get("retry-after");
    const retryAfter = retryAfterRaw ? Number(retryAfterRaw) : undefined;
    const keyStatus = res.headers.get("x-api-key-status");

    if (res.status === 401 && activeKey && !retriedWithoutKey) {
      // Docs: drop a rejected key and retry anonymously.
      activeKey = "";
      droppedInvalidKey = true;
      return request(pathWithQuery, { retriedWithoutKey: true });
    }

    if (!res.ok) {
      let body = {};
      try {
        body = await res.json();
      } catch {
        // non-JSON error body
      }
      throw new MdFromXError({
        status: res.status,
        code: body.code,
        detail: body.detail || body.error || body.title,
        resolution: body.resolution,
        retryAfter,
      });
    }

    const markdown = await res.text();
    return {
      markdown,
      contentType: res.headers.get("content-type") || "",
      cache: res.headers.get("x-cache"),
      source: res.headers.get("x-source"),
      keyStatus,
      droppedInvalidKey,
    };
  }

  async function resolveShortlink(url) {
    const res = await fetch(url, {
      method: "GET",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    return res.url;
  }

  async function extract(job) {
    let current = job;
    if (current.type === "shortlink") {
      const resolved = await resolveShortlink(current.url);
      const { classifyUrl } = await import("./parse.js");
      const next = classifyUrl(resolved);
      if (next.error) {
        throw new MdFromXError({
          status: 400,
          code: next.error,
          detail: `Tautan pendek mengarah ke URL yang tidak didukung: ${resolved}`,
          resolution: "Kirim tautan x.com atau twitter.com (postingan, profil, atau pencarian).",
        });
      }
      current = next;
    }

    const result = await request(pathForJob(current));
    return { ...result, job: current };
  }

  return { extract, request, resolveShortlink };
}

export function pathForJob(job) {
  switch (job.type) {
    case "post": {
      const params = new URLSearchParams({
        url: job.url,
        format: "markdown",
      });
      return `/api/v1/posts?${params}`;
    }
    case "profile": {
      const params = new URLSearchParams({ format: "markdown" });
      if (job.withReplies) params.set("with_replies", "true");
      if (job.withReposts) params.set("with_reposts", "true");
      return `/api/v1/profiles/${encodeURIComponent(job.handle)}?${params}`;
    }
    case "followers":
      return `/api/v1/profiles/${encodeURIComponent(job.handle)}/followers?format=markdown`;
    case "following":
      return `/api/v1/profiles/${encodeURIComponent(job.handle)}/following?format=markdown`;
    case "search": {
      const params = new URLSearchParams({
        q: job.query,
        format: "markdown",
      });
      if (job.feed) params.set("feed", job.feed);
      return `/api/v1/search?${params}`;
    }
    default:
      throw new MdFromXError({
        status: 400,
        code: "unsupported_job",
        detail: `Jenis permintaan tidak didukung: ${job.type}`,
      });
  }
}
