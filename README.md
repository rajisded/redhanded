# Redhanded

Pre-consent tracker audits, in a real browser.

A site can show a polite consent card and still be tracking. Redhanded opens the URL in headless Chromium, as a first-time visitor, and writes down what already happened.

[![Live Demo](https://img.shields.io/badge/Live_Demo-redhanded--ten.vercel.app-8a3a3a?style=flat-square)](https://redhanded-ten.vercel.app)
[![MIT License](https://img.shields.io/badge/license-MIT-555555?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Playwright](https://img.shields.io/badge/Playwright-Chromium-2EAD33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev/)
[![CI](https://github.com/rajisded/redhanded/actions/workflows/ci.yml/badge.svg)](https://github.com/rajisded/redhanded/actions/workflows/ci.yml)

> **Live demo:** [https://redhanded-ten.vercel.app](https://redhanded-ten.vercel.app)

Paste a public URL. The audit returns a 0–100 score, an A–F grade, a verdict, and a fix list. It is practical technical guidance for site owners, agencies, and teams. It is not legal advice, and it does not decide whether a site is compliant.

## Why Redhanded

The banner is the quiet part of the lie. A card slides up — Accept all, Reject all, manage preferences — and it looks like a choice. By then the page has often already called out: third-party trackers, pixels, and beacons, on the order of 300 milliseconds earlier. The visitor has not clicked anything. The tags were in the first HTML.

Reject is supposed to be the other half of that bargain. Often it is a label. The banner leaves, and a fresh load still finds about half of those vendors running, because the script never waited for the click. It was going to fire either way.

Redhanded opens the URL in headless Chromium and records the requests. One context loads the page and does not touch the banner. If a Reject control is there, a new context clicks it. If an Accept control is there, another new context clicks that. When the evidence supports it, the report says **Caught Red-Handed** or **Broken Reject**.

## What it catches

Four verdicts, checked in this order. The first one that applies is the headline. Caught Red-Handed and Broken Reject can both be true.

| Verdict | When it fires |
| --- | --- |
| **Caught Red-Handed: tracked before consent** | Before any choice: a high- or medium-risk tracker, a strong fingerprinting API, or a known tracking cookie. |
| **Broken Reject: trackers still fired after clicking Reject** | Reject was actually clicked, and a high- or medium-risk tracker, a strong fingerprinting API, or a new tracking cookie still showed up afterward. |
| **Low-risk tags before consent** | Only low-risk tags loaded early (Plausible, Fathom, Simple Analytics, Cloudflare Web Analytics, reCAPTCHA, hCaptcha, and similar). This does **not** raise Caught Red-Handed. |
| **No pre-consent tracking detected** | None of the above on this visit. |

Each phase records:

- **Cookies** in that phase's jar — name, domain, path, expiry, HttpOnly, Secure, SameSite, first-party or third-party, and whether the name matches a known tracker (`_ga`, `_fbp`, `_hj`, and the rest of the bundled list). The pre-consent jar is captured before any click. Later phases also record which cookies appeared after the click.
- **`localStorage` and `sessionStorage`** keys, with a short value preview.
- **Requests** that match the bundled host list, plus other third-party calls. Categories: advertising, analytics, session replay, social pixels, fingerprinting services, tag managers, marketing tags, bot protection, and consent platforms. Consent hosts (OneTrust, Cookiebot, CookieYes, Didomi, and the others) are listed and not scored.
- **Fingerprinting APIs**, hooked before page scripts run. Strong signals are canvas (`toDataURL`, `toBlob`, `getImageData`), WebGL and WebGL2 (`getParameter`, `readPixels`), audio context probes, and repeated `document.fonts.check`. Weaker signals are `navigator.deviceMemory`, `hardwareConcurrency`, and `plugins`.
- **Banner behavior.** Known CMPs are OneTrust, Cookiebot, CookieYes, Didomi, Quantcast, and Usercentrics. Other banners are matched by visible button text, including inside shadow DOM.

### DPDP Act 2023 notice signals

If the page links a privacy policy or privacy notice, Redhanded fetches that URL (HTML only, up to five redirects, each one checked again) and looks for six things in the text:

- a Grievance Officer, nodal officer, or Data Protection Officer
- a contact email
- a stated purpose of collection
- third-party or service-provider sharing
- a retention period
- withdrawal of consent, or a way to request deletion

Missing text becomes a deduction and a fix, and only when the policy was actually read. A missing link is its own finding. An unreadable URL (login wall, PDF, failed fetch) is a different one.

This checklist is practical technical guidance for spotting common notice signals. It is **not legal advice** and it does not determine whether a site complies with the DPDP Act 2023.

The visit uses locale `en-IN` and timezone `Asia/Kolkata`. A banner that appears only for an EU IP address will not show up. The report says so.

## How it works

```mermaid
flowchart TD
  url["Public http or https URL"] --> check["SSRF and DNS check"]
  check --> pre["Pre-consent: new Chromium context, no click"]
  pre --> banner{"Banner on that visit?"}
  banner -->|Reject control| rej["Reject: new context, then click"]
  banner -->|no Reject| skipR["Reject skipped"]
  banner -->|no banner| policy["Privacy policy fetch"]
  rej --> accQ{"Accept control?"}
  skipR --> accQ
  accQ -->|yes| acc["Accept: new context, then click"]
  accQ -->|no| policy
  acc --> policy
  policy --> score["Scorer, verdicts, fix list"]
  score --> out["Exports: HTML, PDF, JSON, PNG"]
```

1. The URL is parsed. Only `http` and `https` are allowed, with no embedded credentials. Decimal, hex, octal, and shortened IPv4 literals are treated as IPs, as are IPv4-mapped IPv6 addresses. Hostnames are resolved, and a private answer — including a mixed public and private set — is rejected. Loopback, link-local, and cloud-metadata hosts are blocked. The browser aborts the same class of request if a page tries to reach one later.
2. Chromium opens a fresh context: incognito, locale `en-IN`, timezone `Asia/Kolkata`, viewport 1366×900, service workers blocked. An init script records fingerprinting APIs before the page's own scripts run. The page loads, the network settles for 3.2 seconds, and that capture is the pre-consent phase. Nothing is clicked. After a Reject or Accept click, it settles for another 2.4 seconds.
3. If the banner has a Reject control, Reject is clicked in a **new** context. If it has an Accept control, Accept is clicked in another **new** context. A missing control is skipped, and the report says why.
4. A privacy-policy link on the first page is fetched with the same address checks, redirect by redirect.
5. The scorer turns those findings into a score, verdicts, and a prioritized fix list. HTML, PDF, JSON, and the share card are rendered from the finished audit.

Two scans run at a time. A single audit stops at 85 seconds.

## Score

The score starts at 100 and only moves down. It stops at 0.

| Finding | Points |
| --- | --- |
| Any high- or medium-risk tracker, strong fingerprinting, or known tracking cookie before consent | −22 once |
| Extra vendors before consent, by category, on top of that | Advertising −8 each, cap −24. Analytics −6, cap −18. Session replay −12, cap −24. Social −6, cap −12. Tag manager −8, cap −8. Fingerprinting service −10, cap −10. Marketing −6, cap −12. |
| Strong fingerprinting APIs | −12 |
| Device probes only (no strong API) | −3 |
| Known tracking cookies | −4 each, cap −12 |
| Other third-party cookies | −3 each, cap −9 |
| Low-risk tags, and nothing more serious | −4 each, cap −8 |
| Low-risk tags alongside real tracking | −3 each, cap −6 |
| Tags, strong fingerprinting, or new tracking cookies after a successful Reject | −30 |
| No notice, while tracking ran | −8 |
| Banner offers Accept and no Reject | −10 |
| Reject was visible but the click did not land | −8 |
| No privacy-policy link | −12 |
| Policy link found, page not readable | −6 |
| Policy was read, and a DPDP signal is missing | No grievance contact −5. No purpose −4. No sharing disclosure −4. No retention −3. No withdrawal or deletion −4. |

Grades: **A** 90–100, **B** 80–89, **C** 70–79, **D** 60–69, **F** below 60.

The fix list is ordered P0, then P1, then P2. A clean visit gets one item: run the audit again after the next tag change.

## Features and exports

- **0–100 score and an A–F grade**, with a written deduction for every cut.
- **A fix list** an owner or agency can act on: block tags until a choice, make Reject actually stop them, give Reject equal weight, drop early tracker cookies, and fill specific gaps in the privacy notice.
- **A 1200×630 PNG** for an X post or other share card. Playwright screenshots a fixed-size page; the grade, score, domain, and primary verdict are on it.
- **HTML, PDF, and JSON.** The PDF is an A4 print of the HTML report. The JSON is the full scan result.
- **An SSRF-safe scanner.** Private, loopback, link-local, and metadata targets are refused before the browser opens, and again on every in-page request and policy redirect.
- **A CLI leaderboard.**

```bash
npm run batch -- urls.txt
```

`urls.txt` is one URL per line. Blank lines and `#` comments are ignored. There are no other flags. The command prints progress per URL, pauses 400ms between sites, and ends with a line such as:

```text
Scanned 12 sites — 67% tracked visitors before consent
```

It writes three files in the current directory, ranked worst score first:

- `redhanded-leaderboard.json` — summary, ranked rows, and the full scan results
- `redhanded-leaderboard.csv`
- `redhanded-leaderboard.md`

`urls.example.txt` is the template. `REDHANDED_ALLOW_PRIVATE=1` applies to the batch the same way it applies to the server. Do not set it against the public internet.

## Quick start

Node 20 or newer. The Docker images and CI use Node 22.

```bash
npm install
npm run dev
```

`npm run dev` installs Playwright's Chromium if it is missing, then starts the API on port 8787 and the UI on [http://127.0.0.1:5173](http://127.0.0.1:5173). The dev server proxies `/api` to the API.

Paste a public `http` or `https` URL. A bare hostname is treated as `https://`. Each visitor IP can start 8 audits per 10 minutes, and each host can be audited 6 times per 10 minutes.

The UI shows live progress, the grade, how many trackers and cookies fired before Accept, a before / Reject / Accept timeline, a filterable tracker table, fingerprinting signals, the DPDP checklist, and the fix list.

To run the built app yourself:

```bash
npm run build
NODE_ENV=production npm start
```

`npm start` serves the API and the built UI from `dist/`. With `NODE_ENV=production` and no `PORT`, it listens on port 80.

### Local fixture

The test page sets a tracking cookie, calls canvas `toDataURL`, fires tag hosts, and fires more of them after Reject.

```bash
npm run fixture
REDHANDED_ALLOW_PRIVATE=1 npm run dev
```

Audit `http://127.0.0.1:4099/`. The fixture listens on `PORT` if you set it, otherwise 4099.

`REDHANDED_ALLOW_PRIVATE=1` allows loopback and RFC1918 for that process only. Link-local addresses and metadata hosts stay blocked. Do not set it on a public deployment.

### Tests

```bash
npm test
npm run typecheck
npm run build
```

`npm test` installs Chromium first. Unit tests cover the score, the tracker matcher, the SSRF checks, and the DPDP policy checker. The integration test serves the fixture and runs the real Playwright scanner, including PDF and PNG export.

## Docker

[`Dockerfile`](Dockerfile) is the general image: Node 22, Chromium and its libraries, a production build, and the `node` user.

```bash
docker build -t redhanded .
docker run --rm -p 8080:8080 redhanded
```

The process listens on port 8080. Chromium's browsers are installed under `/ms-playwright`.

On Fly.io, Railway, or Render, use this Dockerfile and set the service port to 8080. Give the machine at least 1 GB of RAM. Do not set `REDHANDED_ALLOW_PRIVATE`.

If Chromium cannot start because the sandbox is unavailable, set `REDHANDED_NO_SANDBOX=1`. A process running as root already passes `--no-sandbox`.

## Vercel

[`Dockerfile.vercel`](Dockerfile.vercel) is the image the live site runs.

**Live deployment:** [https://redhanded-ten.vercel.app](https://redhanded-ten.vercel.app)

This repo also looks like a Vite app. A root `Dockerfile` alone would lose that contest: Vercel would keep the Vite preset. A file named `Dockerfile.vercel` selects the [Container Runtime](https://vercel.com/docs/functions/runtimes/container) instead, which is what this project needs — the API and Chromium have to run in one image. Push the repo to a Vercel project and that file is the one that gets built. No framework switch in the dashboard.

The image installs Chromium, grants the `node` user permission to bind port 80, builds the UI and the API, and serves both there. Vercel routes to port 80 unless the project sets `PORT`; a runtime `PORT` replaces the image default. The image sets `REDHANDED_NO_SANDBOX=1` because this runtime does not provide the user namespaces Chromium's sandbox needs. Do not set `REDHANDED_ALLOW_PRIVATE`.

Give the function at least 2 GB of memory. Chromium is the reason.

Finished audits live in memory on the instance that ran them. The store keeps 40. A new instance does not have the old ones, and a scaled-down container takes them with it.

## API

JSON in, JSON out, except the file downloads. Create an audit, then read it. Progress is a server-sent event stream.

| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/api/health` | `{ "ok": true, "service": "redhanded" }` |
| `POST` | `/api/scans` | Body `{ "url": "https://example.com" }`. `202` `{ "id" }` and the audit starts. `400` if the URL is refused. `429` if the IP or host is over its limit. |
| `GET` | `/api/scans/:id` | `{ id, status, url, error, result }`. `status` is `running`, `done`, or `error`. `404` if the id is gone. |
| `GET` | `/api/scans/:id/events` | `text/event-stream`. Events are `progress` (`stage`, `message`), `complete`, and `failed` (`message`). |
| `GET` | `/api/scans/:id/report.html` | HTML report, as a download. |
| `GET` | `/api/scans/:id/report.pdf` | A4 PDF of that report. |
| `GET` | `/api/scans/:id/report.json` | The full scan result. |
| `GET` | `/api/scans/:id/card.png` | 1200×630 PNG share card. |

Exports return `409` until the audit has finished, and `404` for an unknown id. The UI is served from the same process once the client has been built; in development, Vite serves it and proxies `/api`.

## Configuration

Only these are read by the server, the batch command, or the fixture.

| Variable | What it does |
| --- | --- |
| `PORT` | Listen port. Default is **8787**, or **80** when `NODE_ENV=production`. The Docker image sets **8080**. `Dockerfile.vercel` sets **80**. The fixture defaults to **4099**. |
| `HOST` | Bind address. Default `0.0.0.0`. |
| `NODE_ENV` | `production` selects port 80 when `PORT` is unset. Both Dockerfiles set it. |
| `REDHANDED_NO_SANDBOX` | Set to `1` to launch Chromium with `--no-sandbox` and `--disable-setuid-sandbox`. Also applied when the process uid is 0. `Dockerfile.vercel` sets this. |
| `REDHANDED_ALLOW_PRIVATE` | Set to `1` to allow loopback and RFC1918 targets, for a local fixture. Link-local, cloud metadata, `.internal`, and `.localdomain` stay blocked. Read by the API and by `npm run batch`. Leave it unset on any public host. |

The API trusts `X-Forwarded-For` when it rate-limits. Put it behind a proxy that sets that header honestly.

## Credits

Redhanded is a clean-room build. The idea of showing cookie and tracker behavior in a way a person can feel comes from [Kuberwastaken/cookie](https://github.com/Kuberwastaken/cookie). This project aims that instinct at a different job: evidence from before consent, a real Reject test, and DPDP Act 2023 notice signals a site owner can act on.

## License

[MIT](LICENSE) © 2026 rajisded
