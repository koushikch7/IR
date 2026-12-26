import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import JSZip from 'jszip';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

function getCliArg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === name && argv[i + 1] && !argv[i + 1].startsWith('--')) {
      return argv[i + 1];
    }
    if (arg.startsWith(`${name}=`)) {
      return arg.slice(name.length + 1);
    }
  }
  return undefined;
}

const app = express();
const cliPort = Number(getCliArg('--port'));
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT) || 3000;
const HOST = getCliArg('--host') || process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '8mb' }));

const PROXMOX_BUNDLE_DIR = path.resolve(process.cwd(), 'proxmox-ir-server');

function collectBundleFiles(dir: string, baseDir: string, out: Array<{ relPath: string; content: string }> = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const resolved = path.resolve(full);
    if (!resolved.startsWith(baseDir + path.sep)) continue;
    if (entry.isDirectory()) {
      if (entry.name === '__pycache__' || entry.name === '.git') continue;
      collectBundleFiles(resolved, baseDir, out);
    } else if (entry.isFile()) {
      out.push({
        relPath: path.relative(baseDir, resolved).split(path.sep).join('/'),
        content: fs.readFileSync(resolved, 'utf-8'),
      });
    }
  }
  return out.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

// List runnable Proxmox container files for the in-app Deploy Kit viewer
app.get('/api/proxmox-files', (_req, res) => {
  try {
    const files = collectBundleFiles(PROXMOX_BUNDLE_DIR, PROXMOX_BUNDLE_DIR).filter(
      (f) => !f.relPath.endsWith('__init__.py'),
    );
    res.json({ files });
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to read bundle files.' });
  }
});

// Download complete ready-to-run Proxmox container project as a single ZIP archive
app.get('/api/download/proxmox-server.zip', async (_req, res) => {
  try {
    const zip = new JSZip();
    const files = collectBundleFiles(PROXMOX_BUNDLE_DIR, PROXMOX_BUNDLE_DIR);
    if (files.length === 0) {
      res.status(404).json({ error: 'Proxmox server bundle directory not found.' });
      return;
    }
    const folder = zip.folder('ocustar-ir-server');
    if (!folder) {
      res.status(500).json({ error: 'Could not create zip folder.' });
      return;
    }
    for (const f of files) {
      folder.file(f.relPath, f.content);
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ocustar-ir-server.zip"');
    res.send(buffer);
  } catch (err: unknown) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to build ZIP bundle.' });
  }
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Liveness & readiness probes modeled directly after the enterprise spec
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', service: 'ocustar-studio', uptimeSeconds: Math.round(process.uptime()) });
});

app.get('/readyz', (_req, res) => {
  res.json({
    status: 'ready',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    adapterMode: 'blueprint-simulator',
    timestamp: new Date().toISOString(),
  });
});

// Vision / Pulse Fingerprint Remote Identification endpoint (server-side Gemini Interactions API)
app.post('/api/ai/identify-remote', async (req, res) => {
  try {
    const { mode, imageBase64, mimeType, protocol, addressHex, commandHex, brandHint } = req.body ?? {};
    const ai = getGeminiClient();

    const responseSchema = {
      type: 'object',
      properties: {
        brand: { type: 'string', description: 'Most likely appliance manufacturer.' },
        category: {
          type: 'string',
          enum: ['TV', 'AC_UNIT', 'SETTOP', 'FAN', 'AUDIO', 'PROJECTOR'],
        },
        modelCandidates: {
          type: 'array',
          items: { type: 'string' },
          description: 'Top 2-4 likely model families or remote part codes.',
        },
        protocolRecommendation: { type: 'string' },
        confidenceNote: { type: 'string' },
        hasDiscretePowerLikely: { type: 'boolean' },
        googleHomeTraits: {
          type: 'array',
          items: { type: 'string' },
        },
        detectedButtons: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              group: { type: 'string' },
              googleMapping: { type: 'string' },
            },
            required: ['label', 'group', 'googleMapping'],
          },
        },
        qaChecklist: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: [
        'brand',
        'category',
        'modelCandidates',
        'protocolRecommendation',
        'confidenceNote',
        'hasDiscretePowerLikely',
        'googleHomeTraits',
        'detectedButtons',
        'qaChecklist',
      ],
    };

    const systemInstruction =
      'You are an expert embedded infrared hardware engineer and IRDB matching specialist. ' +
      'Identify the appliance and remote layout accurately. Never invent raw hexadecimal pulse codes ' +
      'as verified fact—recommend protocol families and IRDB verification steps instead.';

    let input: string | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }>;

    if (mode === 'vision' && typeof imageBase64 === 'string' && imageBase64.length > 0) {
      const safeMime =
        typeof mimeType === 'string' && /^image\/(png|jpeg|webp)$/.test(mimeType)
          ? mimeType
          : 'image/jpeg';
      input = [
        { type: 'image', mime_type: safeMime, data: imageBase64 },
        {
          type: 'text',
          text:
            `Inspect this infrared remote control photograph${brandHint ? ` (user hint: ${String(brandHint).slice(0, 80)})` : ''}. ` +
            'Extract its likely brand, device category, model candidates, visible button groups, recommended IR protocol family, Google Smart Home traits, and a concise capture/QA checklist.',
        },
      ];
    } else if (mode === 'pulse') {
      const proto = String(protocol ?? 'NEC').slice(0, 40);
      const addr = String(addressHex ?? '00 00').slice(0, 40);
      const cmd = String(commandHex ?? '00 00').slice(0, 40);
      const hint = String(brandHint ?? '').slice(0, 80);
      input =
        `Analyze this decoded infrared pulse fingerprint: Protocol="${proto}", Address="${addr}", Command="${cmd}"` +
        `${hint ? `, User hint="${hint}"` : ''}. ` +
        'Rank likely appliance brands, device category, model families to search in Flipper-IRDB / probonopd/irdb, discrete power availability, expected standard button layout, and Google Home traits.';
    } else {
      res.status(400).json({ error: 'Provide either mode="vision" with imageBase64 or mode="pulse" with protocol details.' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Model returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({ result: parsed, mode });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected server error during remote identification.';
    res.status(500).json({ error: message });
  }
});

// Enterprise Architecture Advisor endpoint (server-side Gemini Interactions API)
app.post('/api/ai/architecture-review', async (req, res) => {
  try {
    const { question, adoptedIds, pendingCriticalTitles } = req.body ?? {};
    const safeQuestion = String(question ?? '').trim().slice(0, 800);
    if (!safeQuestion) {
      res.status(400).json({ error: 'Please enter a deployment or architecture question to review.' });
      return;
    }

    const ai = getGeminiClient();
    const adoptedList = Array.isArray(adoptedIds) ? adoptedIds.slice(0, 30).join(', ') : 'none';
    const pendingList = Array.isArray(pendingCriticalTitles)
      ? pendingCriticalTitles.slice(0, 12).join('; ')
      : 'none';

    const reviewSchema = {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        riskLevel: { type: 'string', enum: ['Low', 'Moderate', 'High'] },
        recommendations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              action: { type: 'string' },
              verificationCheck: { type: 'string' },
            },
            required: ['title', 'action', 'verificationCheck'],
          },
        },
        configSnippet: { type: 'string' },
      },
      required: ['summary', 'riskLevel', 'recommendations', 'configSnippet'],
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a principal SRE and IoT security architect reviewing a self-hosted Proxmox LXC + Docker platform ' +
        'for an ElkSmart/Ocrustar USB-C IR blaster (Vendor 045c, pyusb user-space, Google Cloud-to-Cloud Smart Home, ' +
        'FastAPI, SQLite WAL, MCP server, and upstream-safe hexagonal architecture). Provide concise, actionable, ' +
        'production-grade guidance without fluff.',
      input:
        `User question: ${safeQuestion}\n` +
        `Currently adopted enhancement IDs: ${adoptedList}\n` +
        `Unadopted high-priority items: ${pendingList}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: reviewSchema,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Model returned an empty architecture review.' });
      return;
    }

    res.json({ result: JSON.parse(rawText) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected server error during architecture review.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);
  let viteInstance: { close: () => Promise<void> } | null = null;

  if (!IS_PROD) {
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server: httpServer } : false,
        watch: hmrEnabled ? {} : null,
        allowedHosts: ['.run.app', 'localhost', '127.0.0.1'],
      },
      appType: 'spa',
    });
    viteInstance = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.on('error', (err) => {
    console.error(`Failed to bind server on ${HOST}:${PORT}:`, err);
    process.exit(1);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`Ocrustar Studio server listening on http://${HOST}:${PORT}`);
  });

  const shutdown = async () => {
    try {
      await viteInstance?.close();
    } catch {
      // ignore close errors during shutdown
    }
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
