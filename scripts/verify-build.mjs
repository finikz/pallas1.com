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

function extractJsonLd(htmlPath, html = fs.readFileSync(htmlPath, "utf8")) {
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

const organizationId = "https://pallas1.com/#organization";
const articles = new Map();
const articleFields = ["@id", "headline", "alternativeHeadline", "datePublished", "dateModified", "inLanguage"];
const insightsDir = path.join(rootDir, "dist", "insights");
if (fs.existsSync(insightsDir)) {
  for (const entry of fs.readdirSync(insightsDir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name === "index.html" || !entry.name.endsWith(".html")) continue;
    const filePath = path.join(insightsDir, entry.name);
    const schemas = extractJsonLd(filePath);
    const article = schemas.flatMap((s) => s["@graph"] || [s]).find((n) => n["@type"] === "Article");
    if (!article) {
      errors.push(`Missing Article schema in dist/insights/${entry.name}`);
      continue;
    }
    const url = `https://pallas1.com/insights/${path.basename(entry.name, ".html")}`;
    articles.set(url, article);
    if (article.mainEntityOfPage !== url || article["@id"] !== url + "#article") {
      errors.push(`Article URL mismatch in dist/insights/${entry.name}`);
    }
    for (const field of articleFields) {
      if (!article[field]) {
        errors.push(`Missing Article.${field} in dist/insights/${entry.name}`);
      }
    }
    if (article.author?.["@id"] !== organizationId || article.publisher?.["@id"] !== organizationId) {
      errors.push(`Invalid Article organization in dist/insights/${entry.name}`);
    }
  }
}

for (const file of ["dist/index.html", "dist/insights/index.html"]) {
  if (!fs.existsSync(file)) {
    errors.push(`Missing ${file}`);
    continue;
  }
  const html = fs.readFileSync(file, "utf8");
  const graph = extractJsonLd(file, html).flatMap((s) => s["@graph"] || [s]);
  const org = graph.find((n) => n["@type"] === "Organization");
  const aliases = org?.alternateName;
  if (org?.["@id"] !== organizationId || !Array.isArray(aliases) || !aliases.includes("智神") || !aliases.includes("Pallas AI")) {
    errors.push(`Missing Organization or bilingual aliases in ${file}`);
  }
  const page = graph.find((n) => ["WebPage", "CollectionPage"].includes(n["@type"]));
  const parts = [page?.hasPart].flat().filter(Boolean);
  const cards = [...html.matchAll(/<a\b(?=[^>]*\bclass="(?:market-insights-card|insight-card)")[^>]*\bhref="([^"]+)"/g)];
  const summaries = graph.filter((n) => n["@type"] === "Article");
  if (!cards.length || cards.length !== summaries.length || cards.length !== parts.length) {
    errors.push(`Article count must match visible cards in ${file}`);
  }
  for (const [, href] of cards) {
    const url = "https://pallas1.com" + href;
    const detail = articles.get(url);
    const summary = summaries.find((n) => n.mainEntityOfPage === url);
    if (!detail || !summary || !parts.some((part) => part["@id"] === detail["@id"]) ||
        articleFields.some((key) => summary[key] !== detail[key]) ||
        summary.author?.["@id"] !== organizationId || summary.publisher?.["@id"] !== organizationId) {
      errors.push(`Article schema mismatch for ${href} in ${file}`);
    }
  }
}

if (errors.length > 0) {
  console.error("Build verification failed:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}

console.log("pallas1.com build hygiene, ai-catalog and Organization/Article verification passed.");
