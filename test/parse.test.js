import { test } from "node:test";
import assert from "node:assert/strict";
import { parseInput, classifyUrl, filenameForJob } from "../src/parse.js";

test("parses a status permalink", () => {
  const { jobs, error } = parseInput(
    "Lihat ini https://x.com/trq212/status/2052809885763747935?s=20",
  );
  assert.equal(error, null);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].type, "post");
  assert.equal(jobs[0].handle, "trq212");
  assert.equal(jobs[0].id, "2052809885763747935");
  assert.equal(jobs[0].url, "https://x.com/trq212/status/2052809885763747935");
});

test("parses twitter.com, mobile, and i/web/status paths", () => {
  assert.equal(
    classifyUrl("https://twitter.com/foo/status/123").type,
    "post",
  );
  assert.equal(
    classifyUrl("https://mobile.twitter.com/foo/status/123").id,
    "123",
  );
  const web = classifyUrl("https://x.com/i/web/status/123");
  assert.equal(web.type, "post");
  assert.equal(web.id, "123");
  assert.equal(web.handle, null);
});

test("parses profile, followers, following, and @handle", () => {
  assert.deepEqual(parseInput("https://x.com/vercel").jobs[0], {
    type: "profile",
    handle: "vercel",
  });
  assert.equal(parseInput("https://x.com/vercel/followers").jobs[0].type, "followers");
  assert.equal(parseInput("https://x.com/vercel/following").jobs[0].type, "following");
  assert.deepEqual(parseInput("@vercel").jobs[0], { type: "profile", handle: "vercel" });
  assert.deepEqual(parseInput("/profile vercel").jobs[0], {
    type: "profile",
    handle: "vercel",
  });
});

test("parses search command and search URL", () => {
  assert.deepEqual(parseInput("/search from:vercel release").jobs[0], {
    type: "search",
    query: "from:vercel release",
  });
  const fromUrl = parseInput("https://x.com/search?q=typescript&src=typed_query");
  assert.equal(fromUrl.jobs[0].type, "search");
  assert.equal(fromUrl.jobs[0].query, "typescript");
});

test("rejects unsupported hosts and empty search", () => {
  assert.equal(parseInput("https://example.com/foo").error, "unsupported_host");
  assert.equal(parseInput("/search").error, "missing_search_query");
  assert.equal(parseInput("halo dunia").error, "unsupported_input");
});

test("treats t.co as a shortlink to resolve later", () => {
  const job = classifyUrl("https://t.co/abc123");
  assert.equal(job.type, "shortlink");
});

test("builds a useful markdown filename", () => {
  assert.equal(
    filenameForJob({ type: "post", handle: "trq212", id: "123" }),
    "trq212-status-123.md",
  );
  assert.equal(filenameForJob({ type: "search", query: "from:vercel release" }), "search-from-vercel-release.md");
});
