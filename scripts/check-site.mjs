import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const PUBLIC_HTML = [
  { file: "index.html", sitemap: "https://useacorn.app/" },
  { file: "support.html", sitemap: "https://useacorn.app/support.html" },
  { file: "changelog/index.html", sitemap: "https://useacorn.app/changelog" },
  { file: "privacy.html", sitemap: "https://useacorn.app/privacy.html" },
  { file: "terms.html", sitemap: "https://useacorn.app/terms.html" },
];

const REQUIRED_META = [
  /<title>[^<]+<\/title>/,
  /<meta\s+name="description"\s+content="[^"]+"/,
  /<link\s+rel="canonical"\s+href="https:\/\/useacorn\.app\/[^"]*"/,
  /property="og:title"/,
  /property="og:description"/,
  /property="og:image"/,
  /property="og:url"/,
  /name="twitter:card"/,
];

const NAV_FOOTER = [
  /href="\/changelog"/,
  /class="footer-nav"/,
  /class="header-nav"/,
];

function checkJsonLd(html, file, errors) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  for (const [, raw] of blocks) {
    try {
      JSON.parse(raw.trim());
    } catch {
      errors.push(`${file}: invalid JSON-LD block`);
    }
  }
}

async function main() {
  const errors = [];
  const sitemap = await fs.readFile(path.join(root, "sitemap.xml"), "utf8");

  for (const entry of PUBLIC_HTML) {
    const html = await fs.readFile(path.join(root, entry.file), "utf8");
    for (const pattern of REQUIRED_META) {
      if (!pattern.test(html)) {
        errors.push(`${entry.file}: missing ${pattern}`);
      }
    }
    for (const pattern of NAV_FOOTER) {
      if (!pattern.test(html)) {
        errors.push(`${entry.file}: missing footer/nav link (${pattern})`);
      }
    }
    if (!sitemap.includes(`<loc>${entry.sitemap}</loc>`)) {
      errors.push(`sitemap.xml: missing ${entry.sitemap}`);
    }
    checkJsonLd(html, entry.file, errors);
  }

  if (!sitemap.includes("<loc>https://useacorn.app/changelog</loc>")) {
    errors.push("sitemap.xml: missing changelog URL");
  }

  const robots = await fs.readFile(path.join(root, "robots.txt"), "utf8");
  if (!robots.includes("Sitemap: https://useacorn.app/sitemap.xml")) {
    errors.push("robots.txt: missing sitemap directive");
  }

  const llms = await fs.readFile(path.join(root, "llms.txt"), "utf8");
  if (!llms.includes("/changelog")) {
    errors.push("llms.txt: missing changelog link");
  }

  try {
    await fs.access(path.join(root, "data", "releases.json"));
  } catch {
    errors.push("data/releases.json: missing (run npm run sync-changelog)");
  }

  if (errors.length) {
    console.error("Site check failed:\n" + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  console.log("Site check passed.");
}

main();