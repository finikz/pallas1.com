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

function extractJsonLd(htmlPath) {
  const html = fs.readFileSync(htmlPath, "utf8");
  const matches = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  if (matches.length === 0) {
    errors.push(`Missing JSON-LD in ${path.relative(rootDir, htmlPath)}`);
    return [];
  }
  return matches.map((m, idx) => {
    try {
      return JSON.parse(m[1]);
    } catch (err) {
      errors.push(`Invalid JSON-LD #${idx + 1} in ${path.relative(rootDir, htmlPath)}: ${err.message}`);
      return null;
    }
  }).filter(Boolean);
}

const distIndexPath = path.join(rootDir, "dist", "index.html");
if (!fs.existsSync(distIndexPath)) {
  errors.push("Missing dist/index.html");
} else {
  const indexSchemas = extractJsonLd(distIndexPath);
  const orgNode = indexSchemas.flatMap((s) => s["@graph"] || [s]).find((n) => n["@type"] === "Organization");
  if (!orgNode) {
    errors.push("Missing Organization schema in dist/index.html");
  } else {
    const alts = Array.isArray(orgNode.alternateName) ? orgNode.alternateName : [];
    if (!alts.includes("智神") || !alts.includes("Pallas AI")) {
      errors.push("Organization.alternateName in dist/index.html must include 智神 and Pallas AI");
    }
  }
}

const insightsDir = path.join(rootDir, "dist", "insights");
if (fs.existsSync(insightsDir)) {
  for (const entry of fs.readdirSync(insightsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".html")) continue;
    const filePath = path.join(insightsDir, entry.name);
    const schemas = extractJsonLd(filePath);
    if (entry.name === "index.html") continue;
    const article = schemas.flatMap((s) => s["@graph"] || [s]).find((n) => n["@type"] === "Article");
    if (!article) {
      errors.push(`Missing Article schema in dist/insights/${entry.name}`);
      continue;
    }
    for (const field of ["headline", "datePublished", "dateModified", "author", "publisher"]) {
      if (!article[field]) {
        errors.push(`Missing Article.${field} in dist/insights/${entry.name}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error("Build verification failed:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}

console.log("pallas1.com build hygiene & ai-catalog verification passed.");
