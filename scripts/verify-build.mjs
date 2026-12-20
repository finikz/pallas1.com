import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const checkDirs = ["dist", "functions"];
const strayPattern = / [23](\.|$)/;
const errors = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (strayPattern.test(entry.name)) {
      errors.push(`Stray conflict file/dir: ${path.relative(rootDir, fullPath)}`);
    }
    if (entry.isDirectory()) {
      walk(fullPath);
    }
  }
}

for (const rel of checkDirs) {
  walk(path.join(rootDir, rel));
}

const catalogPath = path.join(rootDir, "dist", ".well-known", "ai-catalog.json");
if (!fs.existsSync(catalogPath)) {
  errors.push("Missing dist/.well-known/ai-catalog.json");
} else {
  try {
    const parsed = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
    if (!Array.isArray(parsed.resources) || parsed.resources.length < 4) {
      errors.push("dist/.well-known/ai-catalog.json resources incomplete");
    }
  } catch (err) {
    errors.push(`Invalid dist/.well-known/ai-catalog.json: ${err.message}`);
  }
}

if (errors.length > 0) {
  console.error("Build verification failed:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}

console.log("pallas1.com build hygiene & ai-catalog verification passed.");
