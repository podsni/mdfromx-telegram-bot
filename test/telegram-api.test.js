import { test } from "node:test";
import assert from "node:assert/strict";
import { secretMatches } from "../src/telegram-api.js";
import { commandName, errorToUser } from "../src/handle-update.js";

test("secretMatches accepts the exact secret and rejects others", () => {
  assert.equal(secretMatches("abc_123", "abc_123"), true);
  assert.equal(secretMatches("abc_123", "abc_124"), false);
  assert.equal(secretMatches("abc_123", "abc_1234"), false);
  assert.equal(secretMatches("", "abc"), false);
  assert.equal(secretMatches(null, "abc"), false);
});

test("commandName strips bot mention", () => {
  assert.equal(commandName("/start"), "start");
  assert.equal(commandName("/help@SpectraWaveBot"), "help");
  assert.equal(commandName("/search from:vercel"), "search");
  assert.equal(commandName("https://x.com/a/status/1"), null);
});

test("errorToUser covers parser codes", () => {
  assert.match(errorToUser("missing_search_query"), /search/);
  assert.match(errorToUser("unsupported_host"), /x\.com/);
});
