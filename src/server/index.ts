import { buildApp } from './app.js';
import { closeBrowser } from './scan/browser.js';

const defaultPort = process.env.NODE_ENV === 'production' ? 80 : 8787;
const port = Number(process.env.PORT || defaultPort);
const host = process.env.HOST || '0.0.0.0';
const app = await buildApp();

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  await app.close().catch(() => undefined);
  await closeBrowser();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port, host });
console.log(`Redhanded listening on http://${host}:${port}`);
