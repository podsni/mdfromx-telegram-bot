import "dotenv/config";
import { parseInput } from "./parse.js";
import { createClient } from "./mdfromx.js";

const input = process.argv.slice(2).join(" ").trim();
if (!input) {
  console.error("Pemakaian: node src/extract-cli.js <tautan-x-atau-@username-atau-/search query>");
  process.exit(1);
}

const parsed = parseInput(input);
if (parsed.error) {
  console.error(`Input tidak dikenali: ${parsed.error}`);
  process.exit(1);
}

const client = createClient();
for (const job of parsed.jobs) {
  const result = await client.extract(job);
  process.stdout.write(result.markdown);
  if (!result.markdown.endsWith("\n")) process.stdout.write("\n");
}
