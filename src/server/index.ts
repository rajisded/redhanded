import { buildApp } from './app.js';
import { closeBrowser } from './scan/browser.js';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const app = await buildApp();

const shutdown = async () => {
  await app.close().catch(() => undefined);
  await closeBrowser();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port, host });
console.log(`Redhanded listening on http://${host}:${port}`);
