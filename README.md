# Redhanded

Redhanded is a pre-consent tracker audit for website owners, agencies, and teams who need to see what a site does **before anyone clicks Accept**.

It opens the URL in a fresh incognito browser, as a first-time visitor, and records:

- cookies set before any interaction (name, domain, first-party or third-party, HttpOnly, Secure, SameSite)
- `localStorage` and `sessionStorage` keys
- third-party requests matched to a bundled tracker and ad-pixel list (advertising, analytics, session replay, social, fingerprinting, tag managers)
- fingerprinting API calls (canvas, WebGL, audio, font checks, device probes)
- a **Reject** run and an **Accept** run, each in a fresh browser context
- practical privacy-notice signals aligned with India’s DPDP Act 2023 duties

Two verdicts are called out when the evidence supports them:

- **Caught Red-Handed: tracked before consent**
- **Broken Reject: trackers still fired after clicking Reject**

The score runs from 100 down to 0, with an A–F grade and a written deduction for every cut. A fix list tells an owner or agency what to change first.

This is practical technical guidance. It is **not legal advice** and it does not decide whether a site is compliant.

## Quickstart

```bash
npm install
npm run dev
```

`npm run dev` installs Chromium for Playwright if it is missing, then starts the API on port 8787 and the UI on [http://127.0.0.1:5173](http://127.0.0.1:5173).

Paste a public `http` or `https` URL. Private, loopback, link-local, and cloud-metadata addresses are refused. Each visitor IP can start 8 audits per 10 minutes, and each host can be audited 6 times per 10 minutes. Two scans run at once.

The UI shows live progress, the grade, the headline count of trackers and cookies before Accept, a before / Reject / Accept timeline, a filterable tracker table, fingerprinting signals, the DPDP checklist, and the fix list.

Exports from a finished audit:

- HTML report
- PDF report (Playwright print)
- JSON
- a 1200×630 PNG card for an X post

## Batch mode

```bash
npm run batch -- urls.txt
```

`urls.txt` is one URL per line. Blank lines and `#` comments are ignored. The command prints a summary such as:

```text
Scanned 12 sites — 67% tracked visitors before consent
```

It writes three files in the current directory, ranked worst score first:

- `redhanded-leaderboard.json`
- `redhanded-leaderboard.csv`
- `redhanded-leaderboard.md`

A copy of `urls.example.txt` is in the repo.

## Local fixture

A demo page ships with the tests. It sets tracking cookies, calls canvas `toDataURL`, fires tag hosts, and then fires more tags after Reject.

```bash
npm run fixture
REDHANDED_ALLOW_PRIVATE=1 npm run dev
```

Open the UI and audit `http://127.0.0.1:4099/`. `REDHANDED_ALLOW_PRIVATE=1` allows loopback and RFC1918 for that process. Link-local and metadata hosts stay blocked. Do not set that variable on a public deployment.

## How a scan works

1. The URL is parsed and every resolved address is checked. Decimal, hex, octal, shortened IPv4, and IPv4-mapped IPv6 forms are treated as IP literals. Hostnames that resolve to a private address are rejected, including mixed answers.
2. Chromium opens a new context (incognito) with locale `en-IN` and timezone `Asia/Kolkata`. Requests to private or metadata targets are aborted in the browser as well.
3. An init script records fingerprinting APIs before page scripts run.
4. The page loads and the network is given a few seconds to settle. That capture is the pre-consent phase.
5. If a banner is found (OneTrust, Cookiebot, CookieYes, Didomi, Quantcast, Usercentrics, or Accept / Reject text), Reject is clicked in a **new** context and Accept is clicked in another.
6. A privacy-policy link is fetched with the same address checks, redirect by redirect, and scanned for a grievance contact, purposes, third-party sharing, retention, and withdrawal or deletion.
7. The score and fix list are built from those findings.

Banners that appear only for an EU IP address will not show up. The scanner’s IP is the machine it runs on. The locale and timezone are India. That is called out in the report.

### Score

| Finding | Points |
| --- | --- |
| Any high or medium tracker, strong fingerprinting, or known tracking cookie before consent | −22 once |
| Extra advertising / analytics / replay / social / tag manager / marketing / fingerprint vendors | capped per category |
| Strong fingerprinting APIs | −12 |
| Known tracking cookies | −4 each, cap −12 |
| Other third-party cookies | −3 each, cap −9 |
| Low-risk tags only (Plausible, Fathom, reCAPTCHA, and similar) | −4 each, cap −8, and not the red-handed verdict |
| Tags still fire after Reject | −30 |
| No notice while tracking ran, or no Reject control | −8 or −10 |
| No privacy policy link | −12 |
| Missing DPDP notice signals, only if the policy text was read | −3 to −5 each |

Grades: A 90–100, B 80–89, C 70–79, D 60–69, F below 60.

## Docker

```bash
docker build -t redhanded .
docker run --rm -p 8080:8080 redhanded
```

The image installs Chromium and its libraries, builds the UI, and serves the API and the static app on port 8080. The process runs as the `node` user.

- **Fly.io:** `fly launch` and set the internal port to 8080. Give the machine at least 1 GB of RAM.
- **Railway / Render:** use this Dockerfile. Set the service port to 8080. Do not set `REDHANDED_ALLOW_PRIVATE` in production.

If Chromium cannot start in a locked-down sandbox, set `REDHANDED_NO_SANDBOX=1`. Root containers already pass `--no-sandbox`.

## Vercel Container Images

[`Dockerfile.vercel`](Dockerfile.vercel) installs Chromium, builds the UI and the API, and serves both on port 80. A project `PORT` value replaces that port. Vercel uses this file for the [Container Runtime](https://vercel.com/docs/functions/runtimes/container) even when it also detects Vite.

Push the repo to a Vercel project. Give the function at least 2 GB of memory. The image runs as `node` and sets `REDHANDED_NO_SANDBOX=1`, because this runtime does not provide Chromium's sandbox. Do not set `REDHANDED_ALLOW_PRIVATE`.

Finished audits stay in memory on the instance that ran them.

## Tests

```bash
npm test
npm run typecheck
npm run build
```

Unit tests cover the score, the tracker matcher, the SSRF checks, and the DPDP policy checker. The integration test serves the local fixture and runs the real Playwright scanner against it, including PDF and PNG export.

## Inspiration

Redhanded is a clean-room audit tool. The idea of showing cookie and tracker behavior in a way a person can feel is inspired by [Kuberwastaken/cookie](https://github.com/Kuberwastaken/cookie). This project flips that visitor demo into something a site owner can act on.

## License

[MIT](LICENSE)
