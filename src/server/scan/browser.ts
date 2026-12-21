import { chromium, type Browser } from 'playwright';

let browserPromise: Promise<Browser> | null = null;

function launchArgs(): string[] {
  const args = ['--disable-dev-shm-usage', '--disable-blink-features=AutomationControlled'];
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  if (process.env.REDHANDED_NO_SANDBOX === '1' || uid === 0) {
    args.push('--no-sandbox', '--disable-setuid-sandbox');
  }
  return args;
}

export function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true, args: launchArgs() }).catch((error) => {
      browserPromise = null;
      throw error;
    });
  }
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  const pending = browserPromise;
  browserPromise = null;
  if (!pending) return;
  const browser = await pending.catch(() => null);
  await browser?.close().catch(() => undefined);
}

export const AUDIT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
