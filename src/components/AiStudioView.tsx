import { useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, Loader2, Radio, Upload } from 'lucide-react';

interface IdentifiedRemote {
  brand: string;
  category: string;
  modelCandidates: string[];
  protocolRecommendation: string;
  confidenceNote: string;
  hasDiscretePowerLikely: boolean;
  googleHomeTraits: string[];
  detectedButtons: Array<{
    label: string;
    group: string;
    googleMapping: string;
  }>;
  qaChecklist: string[];
}

interface AlignmentTarget {
  id: string;
  name: string;
  angleDeg: number;
  distanceM: number;
  reliability: string;
  tested: boolean;
}

const SAMPLE_IMAGE_URL = '/src/assets/images/sample_remote_photo_1798202126063.jpg';

const INITIAL_ALIGNMENT: AlignmentTarget[] = [
  { id: 'living-tv', name: 'Samsung QLED TV', angleDeg: 0, distanceM: 3.2, reliability: 'Pending', tested: false },
  { id: 'living-ac', name: 'Daikin Inverter AC', angleDeg: -38, distanceM: 3.8, reliability: 'Pending', tested: false },
  { id: 'living-stb', name: '4K Set-Top Box', angleDeg: 14, distanceM: 3.1, reliability: 'Pending', tested: false },
  { id: 'living-fan', name: 'BLDC Ceiling Fan', angleDeg: 52, distanceM: 2.9, reliability: 'Pending', tested: false },
];

async function imageUrlToResizedBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  const response = await fetch(url);
  const blob = await response.blob();
  return fileBlobToResizedBase64(blob);
}

async function fileBlobToResizedBase64(blob: Blob): Promise<{ base64: string; mimeType: string }> {
  const imgUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode uploaded image.'));
      el.src = imgUrl;
    });

    const maxEdge = 1024;
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable for image optimization.');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const [, base64] = dataUrl.split(',');
    return { base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export function AiStudioView() {
  const [mode, setMode] = useState<'vision' | 'pulse'>('vision');
  const [previewUrl, setPreviewUrl] = useState<string>(SAMPLE_IMAGE_URL);
  const [uploadedBlob, setUploadedBlob] = useState<Blob | null>(null);
  const [brandHint, setBrandHint] = useState('');

  // Pulse fingerprint fields
  const [protocol, setProtocol] = useState('Samsung32');
  const [addressHex, setAddressHex] = useState('07 07 00 00');
  const [commandHex, setCommandHex] = useState('99 00 00 00');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IdentifiedRemote | null>(null);

  // Room Alignment & Coverage Wizard
  const [dongleYaw, setDongleYaw] = useState(0);
  const [targets, setTargets] = useState<AlignmentTarget[]>(INITIAL_ALIGNMENT);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setError('Please select a JPEG, PNG, or WebP photograph.');
      return;
    }
    setError(null);
    setUploadedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleIdentify() {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      let body: Record<string, unknown>;
      if (mode === 'vision') {
        const encoded = uploadedBlob
          ? await fileBlobToResizedBase64(uploadedBlob)
          : await imageUrlToResizedBase64(SAMPLE_IMAGE_URL);
        body = {
          mode: 'vision',
          imageBase64: encoded.base64,
          mimeType: encoded.mimeType,
          brandHint: brandHint.trim(),
        };
      } else {
        if (!protocol.trim() || !addressHex.trim()) {
          throw new Error('Provide both an IR protocol name and address hex bytes.');
        }
        body = {
          mode: 'pulse',
          protocol: protocol.trim(),
          addressHex: addressHex.trim(),
          commandHex: commandHex.trim(),
          brandHint: brandHint.trim(),
        };
      }

      const response = await fetch('/api/ai/identify-remote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || `Identification failed (${response.status})`);
      }
      setResult(payload.result as IdentifiedRemote);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to identify remote right now.');
    } finally {
      setLoading(false);
    }
  }

  function runAlignmentSweep() {
    setTargets((prev) =>
      prev.map((t) => {
        const delta = Math.abs(t.angleDeg - dongleYaw);
        const effDistance = t.distanceM + delta * 0.025;
        let reliability = 'Strong (5/5 blasts)';
        if (delta > 65 || effDistance > 5.4) {
          reliability = 'Marginal (reposition dongle)';
        } else if (delta > 40 || effDistance > 4.4) {
          reliability = 'Good (wall-bounce ok)';
        }
        return { ...t, tested: true, reliability };
      }),
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          AI Remote Identification & Alignment Studio
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Client-side EXIF-stripped JPEG optimization feeds server-side structured identification. AI strictly ranks verified IRDB candidates—never executing hallucinated raw hex timings.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800" role="tablist" aria-label="Identification mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'vision'}
          onClick={() => setMode('vision')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            mode === 'vision'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          Vision Photo Mode
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'pulse'}
          onClick={() => setMode('pulse')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            mode === 'pulse'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          Pulse Fingerprint Mode
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Panel */}
        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {mode === 'vision' ? (
            <div className="space-y-3">
              <div className="aspect-[4/3] w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                <img
                  src={previewUrl}
                  alt="Infrared remote control photograph staged for Vision identification"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Remote Photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                {uploadedBlob && (
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedBlob(null);
                      setPreviewUrl(SAMPLE_IMAGE_URL);
                    }}
                    className="px-3 py-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Use Sample
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Automatically downscaled to max 1024 px JPEG (EXIF stripped) before leaving the browser.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="pulse-protocol" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Decoded Protocol
                </label>
                <select
                  id="pulse-protocol"
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="Samsung32">Samsung32</option>
                  <option value="NEC">NEC</option>
                  <option value="NECext">NECext</option>
                  <option value="RC5">RC5</option>
                  <option value="RC6">RC6</option>
                  <option value="SIRC">Sony SIRC</option>
                  <option value="Daikin">Daikin HVAC</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pulse-addr" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Address Hex
                  </label>
                  <input
                    id="pulse-addr"
                    type="text"
                    value={addressHex}
                    onChange={(e) => setAddressHex(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="pulse-cmd" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Command Hex
                  </label>
                  <input
                    id="pulse-cmd"
                    type="text"
                    value={commandHex}
                    onChange={(e) => setCommandHex(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="brand-hint" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Optional Brand or Room Hint
            </label>
            <input
              id="brand-hint"
              type="text"
              value={brandHint}
              onChange={(e) => setBrandHint(e.target.value)}
              placeholder="e.g., Samsung living room TV, Daikin split AC..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={handleIdentify}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {loading ? 'Analyzing Remote...' : mode === 'vision' ? 'Identify Remote Photo' : 'Match Pulse Fingerprint'}
          </button>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 flex items-start gap-2 text-xs text-red-800 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </section>

        {/* Structured Result Panel */}
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 min-h-[320px]">
          {!result ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
              <Camera className="w-6 h-6 text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ready for Structured Identification
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                Run Vision Photo Mode on the sample remote (or upload your own), or switch to Pulse Fingerprint Mode to rank Flipper-IRDB / probonopd/irdb matches and Google Home traits.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">
                    {result.category} · {result.protocolRecommendation}
                  </p>
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-50">
                    {result.brand}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{result.confidenceNote}</p>
                </div>
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                  Discrete Power: {result.hasDiscretePowerLikely ? 'Likely Yes' : 'Verify Toggle'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <h3 className="font-semibold text-slate-700 dark:text-slate-300">IRDB Model Candidates</h3>
                  <ul className="list-disc pl-4 space-y-1 font-mono text-slate-800 dark:text-slate-200">
                    {result.modelCandidates.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-semibold text-slate-700 dark:text-slate-300">Google Home Traits</h3>
                  <ul className="list-disc pl-4 space-y-1 font-mono text-slate-800 dark:text-slate-200">
                    {result.googleHomeTraits.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Mapped Button Layout
                </h3>
                <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="text-left py-2 px-3 font-medium">Button</th>
                        <th className="text-left py-2 px-3 font-medium">Group</th>
                        <th className="text-left py-2 px-3 font-medium">Google Trait Mapping</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {result.detectedButtons.map((btn, i) => (
                        <tr key={i}>
                          <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">{btn.label}</td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{btn.group}</td>
                          <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-400">{btn.googleMapping}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Capture & QA Checklist</h3>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {result.qaChecklist.map((step, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Physical Alignment & Coverage Wizard */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Physical Alignment & Line-of-Sight Coverage Planner
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Adjust the USB-C dongle facing angle to preview IR emitter coverage across living room appliances before running live test blasts.
            </p>
          </div>
          <button
            type="button"
            onClick={runAlignmentSweep}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg whitespace-nowrap cursor-pointer"
          >
            Simulate Test Blast Sweep
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-5 space-y-3">
            <label htmlFor="dongle-yaw" className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Dongle Aim Angle</span>
              <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400">{dongleYaw}°</span>
            </label>
            <input
              id="dongle-yaw"
              type="range"
              min={-60}
              max={60}
              value={dongleYaw}
              onChange={(e) => setDongleYaw(Number(e.target.value))}
              className="w-full accent-teal-700"
            />
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
              <svg viewBox="0 0 260 150" className="w-full h-36" role="img" aria-label="Room IR beam coverage diagram">
                {/* 120-degree IR emitter cone */}
                <g transform={`translate(130, 128) rotate(${dongleYaw})`}>
                  <path d="M 0 0 L -88 -95 A 128 128 0 0 1 88 -95 Z" fill="rgba(15, 107, 90, 0.14)" stroke="rgba(15, 107, 90, 0.55)" strokeWidth="1" />
                  <rect x="-8" y="-4" width="16" height="12" rx="3" fill="#0f172a" />
                </g>
                {targets.map((t) => {
                  const rad = ((t.angleDeg - 90) * Math.PI) / 180;
                  const r = t.distanceM * 25;
                  const x = 130 + Math.cos(rad) * r;
                  const y = 128 + Math.sin(rad) * r;
                  const delta = Math.abs(t.angleDeg - dongleYaw);
                  const fill = delta <= 40 ? '#16a34a' : delta <= 65 ? '#d97706' : '#dc2626';
                  return (
                    <g key={t.id}>
                      <circle cx={x} cy={y} r="5.5" fill={fill} />
                      <text x={x} y={y - 9} textAnchor="middle" fontSize="9" fill="#475569">
                        {t.name.split(' ')[0]}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          <div className="md:col-span-7 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="text-left py-2.5 px-4 font-semibold">Appliance</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Bearing</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Distance</th>
                  <th className="text-left py-2.5 px-4 font-semibold">Alignment Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {targets.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{t.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {t.angleDeg}°
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {t.distanceM.toFixed(1)} m
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{t.reliability}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
