import { createServer } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { extname } from "node:path";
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
  { file: "repedge.html", url: "https://useacorn.app/repedge" },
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

const LOCAL_MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".mp4": "video/mp4",
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      let filePath = decodeURIComponent(url.pathname);
      if (filePath.endsWith("/")) filePath += "index.html";
      const file = path.join(root, filePath.replace(/^\//, ""));
      try {
        const data = await fs.readFile(file);
        res.writeHead(200, {
          "Content-Type":
            LOCAL_MIME[extname(file)] || "application/octet-stream",
        });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({
        server,
        base: `http://127.0.0.1:${server.address().port}`,
      });
    });
  });
}

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

async function assertCtaVisibility(errors) {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    errors.push(
      "headless CTA check: install devDependency playwright (npm install)"
    );
    return;
  }

  const { server, base } = await startStaticServer();
  const browser = await chromium.launch();
  try {
    async function heroCtaState(contextLabel, context) {
      const page = await context.newPage();
      await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(200);
      const mobileClass = await page.evaluate(() =>
        document.documentElement.classList.contains("is-mobile-visitor")
      );
      const shareVisible = await page
        .locator(".hero-copy .acorn-share-actions")
        .isVisible();
      const downloadVisible = await page
        .locator(".hero-copy .acorn-dl-actions")
        .isVisible();
      const shareHintVisible = await page
        .locator(".hero-copy .share-hint")
        .isVisible();
      await context.close();
      return {
        contextLabel,
        mobileClass,
        shareVisible,
        downloadVisible,
        shareHintVisible,
      };
    }

    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      userAgent: DESKTOP_UA,
    });
    const desktop = await heroCtaState("desktop 1440x900", desktopCtx);

    if (desktop.mobileClass) {
      errors.push(
        "headless CTA: desktop UA should not set is-mobile-visitor on <html>"
      );
    }
    if (desktop.shareVisible || desktop.shareHintVisible) {
      errors.push(
        "headless CTA: share CTA/hint must be hidden at 1440x900 with desktop UA"
      );
    }
    if (!desktop.downloadVisible) {
      errors.push(
        "headless CTA: Mac/Windows download buttons must be visible on desktop"
      );
    }

    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent: IPHONE_UA,
      isMobile: true,
      hasTouch: true,
    });
    const mobile = await heroCtaState("iPhone 390x844", mobileCtx);

    if (!mobile.mobileClass) {
      errors.push(
        "headless CTA: iPhone UA should set is-mobile-visitor on <html>"
      );
    }
    if (!mobile.shareVisible) {
      errors.push(
        "headless CTA: share CTA must be visible at 390x844 with iPhone UA"
      );
    }
    if (mobile.downloadVisible) {
      errors.push(
        "headless CTA: download buttons must be hidden on iPhone UA"
      );
    }

  async function assertSquirrelEggState(page, label) {
      await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(200);

      const before = await page.evaluate(() => {
        const mark = document.querySelector("[data-acorn-egg]");
        const squirrel = document.querySelector("[data-squirrel-egg]");
        return {
          markHidden: mark?.hidden ?? true,
          markDisplay: mark ? getComputedStyle(mark).display : "none",
          squirrelHidden: squirrel?.hidden ?? true,
          squirrelDisplay: squirrel
            ? getComputedStyle(squirrel).display
            : "none",
        };
      });

      const markVisibleBefore = await page
        .locator("[data-acorn-egg]")
        .isVisible();
      const squirrelVisibleBefore = await page
        .locator("[data-squirrel-egg]")
        .isVisible();

      if (before.squirrelDisplay !== "none" || squirrelVisibleBefore) {
        errors.push(
          `${label}: squirrel must be display:none and not visible before egg trigger`
        );
      }
      if (before.markDisplay === "none" || !markVisibleBefore) {
        errors.push(
          `${label}: Acorn CTA mark must be visible before egg trigger`
        );
      }
      if (before.squirrelHidden !== true) {
        errors.push(`${label}: squirrel [hidden] must be true initially`);
      }

      for (let click = 0; click < 5; click += 1) {
        await page.click("[data-acorn-egg]");
      }
      await page.waitForTimeout(400);

      const after = await page.evaluate(() => {
        const mark = document.querySelector("[data-acorn-egg]");
        const squirrel = document.querySelector("[data-squirrel-egg]");
        return {
          markHidden: mark?.hidden ?? true,
          markDisplay: mark ? getComputedStyle(mark).display : "none",
          squirrelHidden: squirrel?.hidden ?? true,
          squirrelDisplay: squirrel
            ? getComputedStyle(squirrel).display
            : "none",
        };
      });

      const markVisibleAfter = await page.locator("[data-acorn-egg]").isVisible();
      const squirrelVisibleAfter = await page
        .locator("[data-squirrel-egg]")
        .isVisible();

      if (after.markDisplay !== "none" || markVisibleAfter) {
        errors.push(
          `${label}: Acorn CTA mark must be hidden after five clicks`
        );
      }
      if (after.squirrelDisplay === "none" || !squirrelVisibleAfter) {
        errors.push(
          `${label}: squirrel must be visible after five clicks`
        );
      }
      if (after.squirrelHidden !== false) {
        errors.push(`${label}: squirrel [hidden] must be false after reveal`);
      }
      if (after.markHidden !== true) {
        errors.push(`${label}: Acorn CTA mark [hidden] must be true after reveal`);
      }
    }

    const eggCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      userAgent: DESKTOP_UA,
    });
    const eggPage = await eggCtx.newPage();
    await assertSquirrelEggState(eggPage, "squirrel egg 1440x900");
    await eggCtx.close();
  } finally {
    await browser.close();
    server.close();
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

  await assertCtaVisibility(errors);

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