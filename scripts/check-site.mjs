import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const SITE_ORIGIN = (process.env.SITE_CHECK_ORIGIN || "https://useacorn.app").replace(
  /\/$/,
  ""
);

const PUBLIC_HTML = [
  { file: "index.html", url: "https://useacorn.app/" },
  { file: "support.html", url: "https://useacorn.app/support" },
  { file: "changelog.html", url: "https://useacorn.app/changelog" },
  { file: "privacy.html", url: "https://useacorn.app/privacy" },
  { file: "terms.html", url: "https://useacorn.app/terms" },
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

function extractCanonical(html) {
  const match = html.match(
    /<link\s+rel="canonical"\s+href="(https:\/\/useacorn\.app\/[^"]*)"/
  );
  return match?.[1] ?? null;
}

function extractOgUrl(html) {
  const match = html.match(
    /<meta\s+property="og:url"\s+content="(https:\/\/useacorn\.app\/[^"]*)"/
  );
  return match?.[1] ?? null;
}

function parseSitemapLocs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

function checkJsonLd(html, file, errors) {
  const blocks = [
    ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
  ];
  for (const [, raw] of blocks) {
    try {
      JSON.parse(raw.trim());
    } catch {
      errors.push(`${file}: invalid JSON-LD block`);
    }
  }
}

async function assertDirect200(url, label, errors) {
  const res = await fetch(url, { redirect: "manual" });
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location") || "";
    errors.push(
      `${label}: ${url} redirects (${res.status}) to ${location} — canonical/sitemap URLs must return 200 directly`
    );
    return;
  }
  if (res.status !== 200) {
    errors.push(`${label}: ${url} returned ${res.status}, expected 200`);
  }
}

async function main() {
  const errors = [];
  const sitemapXml = await fs.readFile(path.join(root, "sitemap.xml"), "utf8");
  const sitemapLocs = parseSitemapLocs(sitemapXml);

  const expectedUrls = new Set(PUBLIC_HTML.map((e) => e.url));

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

    const canonical = extractCanonical(html);
    const ogUrl = extractOgUrl(html);
    if (!canonical) {
      errors.push(`${entry.file}: missing canonical link`);
    } else if (canonical !== entry.url) {
      errors.push(
        `${entry.file}: canonical ${canonical} does not match expected ${entry.url}`
      );
    }
    if (ogUrl && ogUrl !== entry.url) {
      errors.push(`${entry.file}: og:url ${ogUrl} does not match expected ${entry.url}`);
    }
    if (!sitemapLocs.includes(entry.url)) {
      errors.push(`sitemap.xml: missing <loc>${entry.url}</loc>`);
    }
    checkJsonLd(html, entry.file, errors);
  }

  const indexHtml = await fs.readFile(path.join(root, "index.html"), "utf8");
  const bannedCopy = [
    { pattern: />On this Mac</i, label: "On this Mac (eyebrow)" },
    { pattern: /Capture stays on your Mac/i, label: "Capture stays on your Mac" },
    { pattern: /notes already on your Mac/i, label: "notes already on your Mac" },
    { pattern: /Calendar data stays on your Mac/i, label: "Calendar data stays on your Mac" },
  ];
  for (const { pattern, label } of bannedCopy) {
    if (pattern.test(indexHtml)) {
      errors.push(`index.html: regressed platform copy (${label})`);
    }
  }

  if (!indexHtml.includes('class="eyebrow">On this computer</')) {
    errors.push('index.html: Live Ask panel should say "On this computer"');
  }
  if (!indexHtml.includes("mobile-head.js")) {
    errors.push("index.html: missing mobile-head.js for mobile CTA detection");
  }
  if (
    !indexHtml.includes("data-acorn-share") ||
    !indexHtml.includes("acorn-share-actions")
  ) {
    errors.push("index.html: missing mobile share CTA markup");
  }

  try {
    await fs.access(path.join(root, "mobile-head.js"));
  } catch {
    errors.push("mobile-head.js: missing");
  }

  for (const loc of sitemapLocs) {
    if (!expectedUrls.has(loc)) {
      errors.push(`sitemap.xml: unexpected loc ${loc} (not in PUBLIC_HTML list)`);
    }
  }

  const robots = await fs.readFile(path.join(root, "robots.txt"), "utf8");
  if (!robots.includes("Sitemap: https://useacorn.app/sitemap.xml")) {
    errors.push("robots.txt: missing sitemap directive");
  }

  const llms = await fs.readFile(path.join(root, "llms.txt"), "utf8");
  if (!llms.includes("https://useacorn.app/changelog")) {
    errors.push("llms.txt: missing changelog URL");
  }
  for (const ext of ["support.html", "privacy.html", "terms.html"]) {
    if (llms.includes(ext)) {
      errors.push(`llms.txt: still links to legacy ${ext} URL`);
    }
  }

  try {
    await fs.access(path.join(root, "data", "releases.json"));
  } catch {
    errors.push("data/releases.json: missing (run npm run sync-changelog)");
  }

  const indexNowKey = (
    await fs.readFile(path.join(root, "data", "indexnow-key.txt"), "utf8")
  ).trim();
  if (!/^[0-9a-f]{32}$/.test(indexNowKey)) {
    errors.push("data/indexnow-key.txt: must be a 32-character hex key");
  }
  const keyFile = path.join(root, `${indexNowKey}.txt`);
  try {
    const keyBody = (await fs.readFile(keyFile, "utf8")).trim();
    if (keyBody !== indexNowKey) {
      errors.push(`${indexNowKey}.txt: file body must equal the key`);
    }
  } catch {
    errors.push(`${indexNowKey}.txt: IndexNow key file missing`);
  }

  if (!errors.length) {
    for (const entry of PUBLIC_HTML) {
      const checkUrl = entry.url.replace("https://useacorn.app", SITE_ORIGIN);
      try {
        await assertDirect200(checkUrl, entry.file, errors);
      } catch (err) {
        errors.push(`${entry.file}: HTTP check failed (${err.message})`);
      }
    }
    for (const loc of sitemapLocs) {
      const checkUrl = loc.replace("https://useacorn.app", SITE_ORIGIN);
      try {
        await assertDirect200(checkUrl, "sitemap", errors);
      } catch (err) {
        errors.push(`sitemap ${loc}: HTTP check failed (${err.message})`);
      }
    }
    const slashChangelog = `${SITE_ORIGIN}/changelog/`;
    try {
      const res = await fetch(slashChangelog, { redirect: "manual" });
      if (res.status < 300 || res.status >= 400) {
        errors.push(`/changelog/ should redirect, got ${res.status}`);
      } else {
        const location = res.headers.get("location") || "";
        const target = new URL(location, SITE_ORIGIN);
        if (target.pathname !== "/changelog") {
          errors.push(`/changelog/ should redirect to /changelog, got ${location}`);
        }
      }
    } catch (err) {
      errors.push(`/changelog/ redirect check failed (${err.message})`);
    }
  }

  if (errors.length) {
    console.error("Site check failed:\n" + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  console.log(`Site check passed (HTTP against ${SITE_ORIGIN}).`);
}

main();