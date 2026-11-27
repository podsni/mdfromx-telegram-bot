import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TELEGRAM_TEXT_LIMIT,
  splitTelegramMessage,
  withPartLabels,
} from "../src/split.js";

test("leaves short text alone", () => {
  assert.deepEqual(splitTelegramMessage("halo"), ["halo"]);
});

test("splits a long document at newlines under the Telegram limit", () => {
  const line = "paragraf cukup panjang untuk diuji pemecahan pesan\n";
  const text = line.repeat(200);
  assert.ok(text.length > TELEGRAM_TEXT_LIMIT);
  const parts = splitTelegramMessage(text);
  assert.ok(parts.length >= 2);
  for (const part of parts) {
    assert.ok(part.length <= 4000);
  }
  assert.equal(
    parts.join("\n").replace(/\s+/g, " ").trim(),
    text.replace(/\s+/g, " ").trim(),
  );
});

test("labeled parts stay within 4096 characters", () => {
  const text = "x".repeat(9000);
  const labeled = withPartLabels(splitTelegramMessage(text));
  assert.ok(labeled.length >= 3);
  for (const part of labeled) {
    assert.ok(part.length <= TELEGRAM_TEXT_LIMIT);
    assert.match(part, /^\(\d+\/\d+\)\n/);
  }
});
