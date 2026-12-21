import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { fileSlug } from './report/escape.js';
import { renderCardHtml } from './report/card.js';
import { renderReportHtml } from './report/htmlReport.js';
import { renderCardPng, renderPdf } from './report/render.js';
import { runScan } from './scan/runScan.js';
import { ScanError } from './errors.js';
import { createRateLimiter, createSemaphore } from './security/rateLimit.js';
import { validateScanUrl } from './security/ssrf.js';
import { completeJob, createJob, failJob, getJob, pushEvent, subscribe } from './store.js';

export interface AppOptions {
  allowPrivate?: boolean;
}

const ipLimit = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 8 });
const hostLimit = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 6 });
const withSlot = createSemaphore(2);

export async function buildApp(options: AppOptions = {}): Promise<FastifyInstance> {
  const allowPrivate = options.allowPrivate ?? process.env.REDHANDED_ALLOW_PRIVATE === '1';
  const app = Fastify({ logger: false, trustProxy: true, bodyLimit: 16_384 });

  app.get('/api/health', async () => ({ ok: true, service: 'redhanded' }));

  app.post('/api/scans', async (request, reply) => {
    const body = request.body as { url?: unknown } | undefined;
    const url = body?.url;
    if (typeof url !== 'string' || !url.trim()) {
      return reply.code(400).send({ error: 'Enter a public http or https URL.' });
    }
    const ip = request.ip || 'local';
    const ipResult = ipLimit.check(`ip:${ip}`);
    if (!ipResult.ok) {
      return reply.code(429).send({
        error: `Too many audits from this network. Try again in ${ipResult.retryAfterSec}s.`,
      });
    }
    let parsed: URL;
    try {
      parsed = await validateScanUrl(url, { allowPrivate });
    } catch (error) {
      const message = error instanceof ScanError ? error.message : 'Enter a public http or https URL.';
      return reply.code(400).send({ error: message });
    }
    const hostResult = hostLimit.check(`host:${parsed.hostname}`);
    if (!hostResult.ok) {
      return reply.code(429).send({
        error: `This host was audited recently. Try again in ${hostResult.retryAfterSec}s.`,
      });
    }
    const job = createJob(parsed.toString());
    void runJob(job.id, parsed.toString(), allowPrivate);
    return reply.code(202).send({ id: job.id });
  });

  app.get('/api/scans/:id', async (request, reply) => {
    const job = getJob((request.params as { id: string }).id);
    if (!job) return reply.code(404).send({ error: 'Scan not found.' });
    return {
      id: job.id,
      status: job.status,
      url: job.url,
      error: job.error,
      result: job.result,
    };
  });

  app.get('/api/scans/:id/events', async (request, reply) => {
    const job = getJob((request.params as { id: string }).id);
    if (!job) return reply.code(404).send({ error: 'Scan not found.' });
    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const send = (event: { type: string }) => {
      reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };
    for (const event of job.events) send(event);
    if (job.status !== 'running') {
      reply.raw.end();
      return;
    }
    const unsubscribe = subscribe(job.id, (event) => {
      send(event);
      if (event.type === 'complete' || event.type === 'failed') {
        unsubscribe();
        reply.raw.end();
      }
    });
    request.raw.on('close', () => unsubscribe());
  });

  app.get('/api/scans/:id/report.html', async (request, reply) => sendReport(request, reply, 'html'));
  app.get('/api/scans/:id/report.pdf', async (request, reply) => sendReport(request, reply, 'pdf'));
  app.get('/api/scans/:id/card.png', async (request, reply) => sendReport(request, reply, 'png'));
  app.get('/api/scans/:id/report.json', async (request, reply) => sendReport(request, reply, 'json'));

  const clientDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'client');
  if (existsSync(clientDir)) {
    await app.register(fastifyStatic, { root: clientDir });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) {
        reply.code(404).send({ error: 'Not found.' });
        return;
      }
      reply.sendFile('index.html');
    });
  }

  return app;
}

async function runJob(id: string, url: string, allowPrivate: boolean) {
  pushEvent(id, { type: 'progress', stage: 'validate', message: 'Starting the audit' });
  try {
    const result = await withSlot(() =>
      runScan(url, {
        id,
        allowPrivate,
        onProgress: (stage, message) => pushEvent(id, { type: 'progress', stage, message }),
      }),
    );
    completeJob(id, result);
    pushEvent(id, { type: 'complete' });
  } catch (error) {
    const message = error instanceof ScanError ? error.message : 'The audit failed before it could finish.';
    failJob(id, message);
    pushEvent(id, { type: 'failed', message });
    console.error(error);
  }
}

async function sendReport(
  request: { params: unknown },
  reply: { code: (status: number) => { send: (body: unknown) => unknown }; header: (name: string, value: string) => void; type: (value: string) => void; send: (body: unknown) => unknown },
  kind: 'html' | 'pdf' | 'png' | 'json',
) {
  const job = getJob((request.params as { id: string }).id);
  if (!job) return reply.code(404).send({ error: 'Scan not found.' });
  if (!job.result) return reply.code(409).send({ error: 'The audit is not finished yet.' });
  const slug = fileSlug(job.result.domain);
  if (kind === 'json') {
    reply.header('content-disposition', `attachment; filename="redhanded-${slug}.json"`);
    reply.type('application/json');
    return reply.send(job.result);
  }
  if (kind === 'html') {
    reply.header('content-disposition', `attachment; filename="redhanded-${slug}.html"`);
    reply.type('text/html; charset=utf-8');
    return reply.send(renderReportHtml(job.result));
  }
  if (kind === 'pdf') {
    const pdf = await renderPdf(renderReportHtml(job.result));
    reply.header('content-disposition', `attachment; filename="redhanded-${slug}.pdf"`);
    reply.type('application/pdf');
    return reply.send(pdf);
  }
  const png = await renderCardPng(renderCardHtml(job.result));
  reply.header('content-disposition', `attachment; filename="redhanded-${slug}.png"`);
  reply.type('image/png');
  return reply.send(png);
}
