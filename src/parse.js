const URL_RE = /https?:\/\/[^\s<>\]()]+/gi;

const X_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
  "mobile.x.com",
  "mdfromx.com",
  "www.mdfromx.com",
  "t.co",
]);

const HANDLE_RE = /^@?([A-Za-z0-9_]{1,15})$/;

export function trimTrailingPunctuation(value) {
  return value.replace(/[.,;:!?)\]}'"]+$/g, "");
}

export function extractUrls(text) {
  const matches = text.match(URL_RE) ?? [];
  return matches.map(trimTrailingPunctuation);
}

export function isSupportedHost(hostname) {
  return X_HOSTS.has(String(hostname).toLowerCase());
}

export function parseHandle(value) {
  const match = String(value).trim().match(HANDLE_RE);
  return match ? match[1] : null;
}

/**
 * Turn a user message into one or more extraction jobs.
 * Returns { jobs, error }.
 */
export function parseInput(text) {
  const raw = String(text ?? "").trim();
  if (!raw) {
    return { jobs: [], error: "empty" };
  }

  const searchCmd = raw.match(/^\/search(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (searchCmd) {
    const query = (searchCmd[1] ?? "").trim();
    if (!query) {
      return { jobs: [], error: "missing_search_query" };
    }
    return { jobs: [{ type: "search", query }], error: null };
  }

  const profileCmd = raw.match(/^\/profile(?:@\w+)?(?:\s+(@?[A-Za-z0-9_]{1,15}))?\s*$/i);
  if (profileCmd) {
    const handle = parseHandle(profileCmd[1] ?? "");
    if (!handle) {
      return { jobs: [], error: "missing_handle" };
    }
    return { jobs: [{ type: "profile", handle }], error: null };
  }

  const urls = extractUrls(raw);
  if (urls.length > 0) {
    const jobs = [];
    for (const url of urls.slice(0, 3)) {
      const job = classifyUrl(url);
      if (job.error) {
        return { jobs: [], error: job.error, url };
      }
      jobs.push(job);
    }
    return { jobs, error: null };
  }

  const handleOnly = parseHandle(raw.replace(/^profil(?:e)?\s+/i, ""));
  if (handleOnly) {
    return { jobs: [{ type: "profile", handle: handleOnly }], error: null };
  }

  return { jobs: [], error: "unsupported_input" };
}

export function classifyUrl(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return { error: "invalid_url", url: urlString };
  }

  const host = url.hostname.toLowerCase();
  if (host === "t.co") {
    return { type: "shortlink", url: url.toString() };
  }

  if (!isSupportedHost(host)) {
    return { error: "unsupported_host", url: urlString };
  }

  const path = url.pathname.replace(/\/+$/, "") || "/";
  const segments = path.split("/").filter(Boolean);

  if (segments[0] === "search") {
    const query = url.searchParams.get("q") ?? "";
    if (!query.trim()) {
      return { error: "missing_search_query", url: urlString };
    }
    const job = { type: "search", query: query.trim() };
    const feed = url.searchParams.get("feed");
    if (feed) job.feed = feed;
    return job;
  }

  // /{handle}/status/{id} or /i/web/status/{id} or /i/status/{id}
  const statusIdx = segments.indexOf("status");
  if (statusIdx >= 0 && segments[statusIdx + 1] && /^\d+$/.test(segments[statusIdx + 1])) {
    const id = segments[statusIdx + 1];
    const maybeHandle = segments[0];
    const handle =
      maybeHandle && maybeHandle !== "i" && maybeHandle !== "status"
        ? maybeHandle
        : null;
    return {
      type: "post",
      url: canonicalStatusUrl(handle, id),
      handle,
      id,
    };
  }

  if (segments.length >= 2 && isHandle(segments[0])) {
    const handle = segments[0];
    const resource = segments[1].toLowerCase();
    if (resource === "followers") {
      return { type: "followers", handle };
    }
    if (resource === "following") {
      return { type: "following", handle };
    }
    if (resource === "with_replies") {
      return { type: "profile", handle, withReplies: true };
    }
    // /{handle}/posts is a bulk import — skip it and treat as a regular profile
    // so we don't burn the tight import quota.
    if (resource === "posts") {
      return { type: "profile", handle };
    }
  }

  if (segments.length === 1 && isHandle(segments[0])) {
    const job = { type: "profile", handle: segments[0] };
    if (url.searchParams.get("with_replies") === "true") job.withReplies = true;
    if (url.searchParams.get("with_reposts") === "true") job.withReposts = true;
    return job;
  }

  return { error: "unsupported_path", url: urlString };
}

function isHandle(value) {
  return /^[A-Za-z0-9_]{1,15}$/.test(value);
}

function canonicalStatusUrl(handle, id) {
  const h = handle || "i";
  return `https://x.com/${h}/status/${id}`;
}

export function filenameForJob(job, markdown) {
  if (job.type === "post") {
    const handle = job.handle || "post";
    return `${handle}-status-${job.id}.md`;
  }
  if (job.type === "profile") return `profile-${job.handle}.md`;
  if (job.type === "followers") return `followers-${job.handle}.md`;
  if (job.type === "following") return `following-${job.handle}.md`;
  if (job.type === "search") {
    const slug = job.query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    return `search-${slug || "query"}.md`;
  }
  const heading = String(markdown ?? "")
    .split("\n")
    .find((line) => line.startsWith("#"))
    ?.replace(/^#+\s*/, "")
    .replace(/[^\w.-]+/g, "-")
    .slice(0, 40);
  return `${heading || "mdfromx-extract"}.md`;
}
