import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const dataPath = path.join(root, "data", "releases.json");

const RELEASES_API =
  "https://api.github.com/repos/kvnpyy/acorn-releases/releases?per_page=100";

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeXml(value) {
  return escapeHtml(value);
}

function versionFromTag(tag) {
  return String(tag || "")
    .trim()
    .replace(/^v/i, "");
}

function anchorId(version) {
  return `v${version.replace(/\./g, "-")}`;
}

function highlightsFromBody(body) {
  const text = String(body || "").trim();
  if (!text) return "Release notes on GitHub.";
  const macMatch = text.match(/\nMac:/i);
  const block = macMatch ? text.slice(0, macMatch.index) : text.split("\n\n")[0];
  return block.replace(/\s+/g, " ").trim() || "Release notes on GitHub.";
}

function parseRelease(entry) {
  const version = versionFromTag(entry.tag_name);
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
  const published = String(entry.published_at || "").slice(0, 10);
  if (!published) return null;
  return {
    version,
    published,
    highlights: highlightsFromBody(entry.body),
    htmlUrl:
      entry.html_url ||
      `https://github.com/kvnpyy/acorn-releases/releases/tag/v${version}`,
  };
}

async function loadFallback() {
  try {
    const raw = await fs.readFile(dataPath, "utf8");
    const data = JSON.parse(raw);
    if (Array.isArray(data.releases) && data.releases.length) return data;
  } catch {
    /* first run */
  }
  return { syncedAt: null, releases: [] };
}

async function fetchReleases() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(RELEASES_API, {
      signal: controller.signal,
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "AcornSite-ChangelogSync (+https://useacorn.app/)",
      },
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const payload = await res.json();
    const releases = payload
      .filter((entry) => !entry.draft)
      .map(parseRelease)
      .filter(Boolean)
      .sort((a, b) => b.published.localeCompare(a.published));
    if (!releases.length) throw new Error("No releases parsed");
    return {
      syncedAt: new Date().toISOString(),
      releases,
    };
  } finally {
    clearTimeout(timer);
  }
}

function headerNav(current) {
  const supportCurrent =
    current === "support" ? ' aria-current="page"' : "";
  const changelogCurrent =
    current === "changelog" ? ' aria-current="page"' : "";
  return `        <nav class="header-nav">
          <a class="nav-link" href="/support"${supportCurrent}>Support</a>
          <a class="nav-link" href="/changelog"${changelogCurrent}>Changelog</a>
          <a class="nav-link" href="/privacy">Privacy</a>
          <a
            class="nav-social"
            href="https://www.linkedin.com/company/useacorn/"
            target="_blank"
            rel="me noopener noreferrer"
            aria-label="Acorn on LinkedIn"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43A2.06 2.06 0 1 1 5.33 3.3a2.06 2.06 0 0 1 .01 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.23 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.46c.98 0 1.77-.77 1.77-1.73V1.73C24 .77 23.21 0 22.23 0z"/>
            </svg>
          </a>
          <a class="btn btn-primary btn-sm header-cta acorn-dl-cta" href="/downloads/acorn-mac.dmg">
            <span class="cta-full">Download for Mac</span>
            <span class="cta-short">Download</span>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 3v8M4.5 8.5 8 12l3.5-3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </a>
          <button type="button" class="btn btn-primary btn-sm header-cta acorn-share-cta" data-acorn-share>
            <span class="cta-full">Send this to my computer</span>
            <span class="cta-short">Send link</span>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M11 9.5v3.5H5V9.5M8 2v8m0 0-2.5-2.5M8 10l2.5-2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </nav>`;
}

function siteFooter() {
  return `    <footer class="site-footer">
      <div class="wrap footer-inner">
        <div class="footer-brand">
          <p>Beta. From RepEdge. Built on Anarlog (MIT).</p>
        </div>
        <nav class="footer-nav" aria-label="Footer">
          <a href="/support">Support</a>
          <a href="/changelog">Changelog</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a
            href="https://www.linkedin.com/company/useacorn/"
            target="_blank"
            rel="me noopener noreferrer"
            >LinkedIn</a>
          <a href="mailto:hello@useacorn.app">hello@useacorn.app</a>
        </nav>
      </div>
    </footer>`;
}

function buildChangelogHtml(data) {
  const latest = data.releases[0];
  const lastmod = latest?.published || "2026-12-15";
  const itemList = data.releases.map((release, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: `Acorn ${release.version}`,
    url: `https://useacorn.app/changelog#${anchorId(release.version)}`,
  }));

  const entries = data.releases
    .map((release) => {
      const id = anchorId(release.version);
      return `          <article class="changelog-entry" id="${id}">
            <header class="changelog-entry-head">
              <h2>
                <a href="#${id}">Acorn ${escapeHtml(release.version)}</a>
              </h2>
              <time datetime="${release.published}">${release.published}</time>
            </header>
            <p class="changelog-highlights">${escapeHtml(release.highlights)}</p>
            <p class="fine">
              <a href="${escapeHtml(release.htmlUrl)}" rel="noopener noreferrer">Full release notes on GitHub</a>
            </p>
          </article>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Changelog — Acorn</title>
    <meta
      name="description"
      content="What's new in Acorn: version history and release highlights for the local meeting notes app for Mac and Windows."
    />
    <meta name="theme-color" content="#f6f0e5" />
    <meta name="color-scheme" content="light" />
    <meta name="application-name" content="Acorn" />
    <meta name="apple-mobile-web-app-title" content="Acorn" />
    <link rel="canonical" href="https://useacorn.app/changelog" />
    <link rel="alternate" type="application/atom+xml" title="Acorn changelog" href="/changelog.atom" />
    <link rel="icon" href="/images/favicon.png" type="image/png" />
    <link rel="apple-touch-icon" href="/images/apple-touch.png" />
    <link rel="preload" href="/fonts/newsreader.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/fonts/libre-franklin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/styles.css?v=29" />
    <script src="/mobile-head.js"></script>
    <meta property="og:site_name" content="Acorn" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:title" content="Changelog — Acorn" />
    <meta
      property="og:description"
      content="Version history and release highlights for Acorn, local meeting notes for Mac and Windows."
    />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://useacorn.app/changelog" />
    <meta property="og:image" content="https://useacorn.app/images/og.jpg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta
      property="og:image:alt"
      content="Acorn — local meeting notes for Mac and Windows"
    />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Changelog — Acorn" />
    <meta
      name="twitter:description"
      content="Version history and release highlights for Acorn, local meeting notes for Mac and Windows."
    />
    <meta name="twitter:image" content="https://useacorn.app/images/og.jpg" />
    <meta
      name="twitter:image:alt"
      content="Acorn — local meeting notes for Mac and Windows"
    />
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "CollectionPage",
            "@id": "https://useacorn.app/changelog#webpage",
            "name": "Changelog — Acorn",
            "url": "https://useacorn.app/changelog",
            "description": "Release history for Acorn, the local meeting notes app for Mac and Windows.",
            "dateModified": "${lastmod}",
            "isPartOf": { "@id": "https://useacorn.app/#website" },
            "about": { "@id": "https://useacorn.app/#app" }
          },
          {
            "@type": "ItemList",
            "@id": "https://useacorn.app/changelog#releases",
            "name": "Acorn releases",
            "itemListElement": ${JSON.stringify(itemList)}
          }
        ]
      }
    </script>
  </head>
  <body class="legal-page">
    <a class="skip" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="wrap header-inner">
        <a class="brand" href="/" aria-label="Acorn home">
          <img class="brand-icon" src="/images/acorn-icon.png" alt="" width="256" height="256" />
          <img class="brand-wordmark" src="/images/wordmark.png" alt="" width="663" height="220" />
        </a>
${headerNav("changelog")}
      </div>
    </header>

    <main id="main">
      <section class="wrap hero page-hero">
        <p class="kicker">Updates</p>
        <h1>Changelog</h1>
        <p class="lede">
          Release highlights for Acorn on Mac and Windows. Latest:
          <span class="acorn-version">${escapeHtml(latest?.version || "")}</span>.
          <a href="/changelog.atom">Atom feed</a>.
        </p>
      </section>

      <hr class="rule" />

      <section class="wrap band changelog-body" aria-labelledby="history">
        <h2 id="history" class="visually-hidden">Release history</h2>
        <div class="changelog-list">
${entries}
        </div>
      </section>
    </main>

${siteFooter()}
    <script src="/script.js?v=23"></script>
  </body>
</html>
`;
}

function buildChangelogAtom(data) {
  const updated = data.releases[0]?.published || "2026-12-15";
  const entries = data.releases
    .map((release) => {
      const id = anchorId(release.version);
      return `  <entry>
    <title>Acorn ${escapeXml(release.version)}</title>
    <link href="https://useacorn.app/changelog#${id}" />
    <id>https://useacorn.app/changelog#${id}</id>
    <updated>${release.published}T12:00:00Z</updated>
    <summary>${escapeXml(release.highlights)}</summary>
  </entry>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Acorn changelog</title>
  <subtitle>Release highlights for Acorn</subtitle>
  <link href="https://useacorn.app/changelog" />
  <link rel="self" href="https://useacorn.app/changelog.atom" />
  <id>https://useacorn.app/changelog</id>
  <updated>${updated}T12:00:00Z</updated>
  <author>
    <name>Acorn</name>
    <uri>https://useacorn.app/</uri>
  </author>
${entries}
</feed>
`;
}

async function main() {
  const fallback = await loadFallback();
  let data = fallback;
  try {
    data = await fetchReleases();
    console.log(`Synced ${data.releases.length} releases from GitHub.`);
  } catch (err) {
    if (!fallback.releases.length) {
      console.error(err);
      process.exit(1);
    }
    console.warn(`GitHub unavailable (${err.message}); using committed releases.json.`);
    data = fallback;
  }

  await fs.mkdir(path.join(root, "data"), { recursive: true });
  await fs.writeFile(dataPath, `${JSON.stringify(data, null, 2)}\n`);

  await fs.writeFile(path.join(root, "changelog.html"), buildChangelogHtml(data));
  await fs.writeFile(
    path.join(root, "changelog.atom"),
    buildChangelogAtom(data)
  );
  console.log("Wrote changelog.html and changelog.atom");
}

main();