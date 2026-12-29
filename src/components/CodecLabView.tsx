import { useMemo, useState } from 'react';
import { Copy, Check, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import {
  analyzeSignalQuality,
  evaluateConservativeRecovery,
  parseRawPulses,
  parseRawPulsesPreserveZeros,
  rawToProntoHex,
  SAMPLE_IR_SIGNALS,
  toElkSmartFrameSummary,
  toFlipperIrFormat,
  toIrplusXmlFormat,
  toLircConfigFormat,
} from '../utils/irCodec';

export function CodecLabView() {
  const [selectedSampleId, setSelectedSampleId] = useState(SAMPLE_IR_SIGNALS[0].id);
  const initialSample = SAMPLE_IR_SIGNALS[0];

  const [signalName, setSignalName] = useState(initialSample.name);
  const [protocol, setProtocol] = useState<string>(initialSample.protocol);
  const [frequencyHz, setFrequencyHz] = useState(initialSample.frequencyHz);
  const [rawInput, setRawInput] = useState(initialSample.rawPulsesUs.join(' '));
  const [exportTab, setExportTab] = useState<'flipper' | 'lirc' | 'irplus'>('flipper');
  const [flipperMode, setFlipperMode] = useState<'raw' | 'parsed'>('raw');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeSample = SAMPLE_IR_SIGNALS.find((s) => s.id === selectedSampleId) ?? SAMPLE_IR_SIGNALS[0];

  function loadSample(id: string) {
    const sample = SAMPLE_IR_SIGNALS.find((s) => s.id === id);
    if (!sample) return;
    setSelectedSampleId(sample.id);
    setSignalName(sample.name);
    setProtocol(sample.protocol);
    setFrequencyHz(sample.frequencyHz);
    setRawInput(sample.rawPulsesUs.join(' '));
  }

  const rawWithZeros = useMemo(() => parseRawPulsesPreserveZeros(rawInput), [rawInput]);
  const recovery = useMemo(() => evaluateConservativeRecovery(rawWithZeros), [rawWithZeros]);
  const pulses = useMemo(
    () => (recovery.state === 'recovered_nec' ? recovery.usablePulses : parseRawPulses(rawInput)),
    [recovery, rawInput],
  );
  const qa = useMemo(() => analyzeSignalQuality(pulses, frequencyHz), [pulses, frequencyHz]);
  const prontoHex = useMemo(() => rawToProntoHex(pulses, frequencyHz), [pulses, frequencyHz]);
  const flipperText = useMemo(
    () =>
      toFlipperIrFormat({
        name: signalName,
        protocol,
        addressHex: activeSample.addressHex,
        commandHex: activeSample.commandHex,
        frequencyHz,
        pulsesUs: pulses,
        mode: flipperMode,
      }),
    [signalName, protocol, activeSample.addressHex, activeSample.commandHex, frequencyHz, pulses, flipperMode],
  );
  const lircText = useMemo(
    () =>
      toLircConfigFormat({
        remoteName: activeSample.brand || 'learned_remote',
        frequencyHz,
        buttons: [{ label: signalName || 'KEY_POWER', pulsesUs: pulses, frequencyHz }],
      }),
    [activeSample.brand, frequencyHz, signalName, pulses],
  );
  const irplusText = useMemo(
    () =>
      toIrplusXmlFormat({
        manufacturer: activeSample.brand || 'Learned',
        model: activeSample.category,
        buttons: [{ label: signalName || 'Power', pulsesUs: pulses }],
      }),
    [activeSample.brand, activeSample.category, signalName, pulses],
  );
  const activeExportText = exportTab === 'flipper' ? flipperText : exportTab === 'lirc' ? lircText : irplusText;
  const elkSummary = useMemo(() => toElkSmartFrameSummary(pulses, frequencyHz), [pulses, frequencyHz]);

  // Build SVG waveform path (showing first ~40000us for readable resolution)
  const waveformPath = useMemo(() => {
    if (pulses.length === 0) return '';
    const displayPulses = pulses.slice(0, 48);
    const total = Math.max(1, displayPulses.reduce((acc, p) => acc + p, 0));
    const width = 760;
    let x = 0;
    const pts: string[] = [];

    displayPulses.forEach((p, idx) => {
      const isMark = idx % 2 === 0;
      const y = isMark ? 16 : 68;
      const segW = Math.max(2, (p / total) * width);
      pts.push(idx === 0 ? `M ${x.toFixed(1)} 68 L ${x.toFixed(1)} ${y}` : `L ${x.toFixed(1)} ${y}`);
      x += segW;
      pts.push(`L ${x.toFixed(1)} ${y}`);
    });
    pts.push(`L ${x.toFixed(1)} 68`);
    return pts.join(' ');
  }, [pulses]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Signal Codec & QA Analyzer
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Inspect raw pulse trains, verify conservative NEC tail recovery matching capture.py, and preview Pronto Hex, Flipper .ir, LIRC, IRPLUS, and ElkSmart bulk framing.
        </p>
      </div>

      {/* Preset Selector */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Sample IR captures">
        {SAMPLE_IR_SIGNALS.map((sample) => (
          <button
            key={sample.id}
            type="button"
            onClick={() => loadSample(sample.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors duration-100 whitespace-nowrap cursor-pointer ${
              selectedSampleId === sample.id
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600 dark:border-teal-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800'
            }`}
          >
            {sample.name}
          </button>
        ))}
      </div>

      {/* Waveform Oscilloscope */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <span className="text-slate-300">Pulse Envelope Preview (first 48 edges)</span>
          <span className="text-teal-400 tabular-nums">
            {(frequencyHz / 1000).toFixed(1)} kHz · {pulses.length} edges · {qa.totalDurationMs} ms
          </span>
        </div>
        <div className="overflow-x-auto">
          <svg
            viewBox="0 0 810 86"
            className="w-full h-24 min-w-[560px]"
            role="img"
            aria-label="Infrared pulse waveform diagram"
          >
            <text x="0" y="19" fontSize="9" fill="#64748b" fontFamily="monospace">MARK</text>
            <text x="0" y="71" fontSize="9" fill="#64748b" fontFamily="monospace">SPACE</text>
            <g transform="translate(38, 0)">
              <line x1="0" y1="68" x2="760" y2="68" stroke="#1e293b" strokeWidth="1" />
              <line x1="0" y1="16" x2="760" y2="16" stroke="#1e293b" strokeWidth="1" strokeDasharray="4 4" />
              <path d={waveformPath} fill="none" stroke="#2dd4bf" strokeWidth="2" strokeLinejoin="miter" />
            </g>
          </svg>
        </div>
      </section>

      {/* Main Split: Inputs + Signal QA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="codec-signal-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Signal Name
              </label>
              <input
                id="codec-signal-name"
                type="text"
                value={signalName}
                onChange={(e) => setSignalName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="codec-freq" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Carrier (Hz)
              </label>
              <input
                id="codec-freq"
                type="number"
                min={20000}
                max={60000}
                step={100}
                value={frequencyHz}
                onChange={(e) => setFrequencyHz(Number(e.target.value) || 38000)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="codec-raw" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Raw Microsecond Timings (mark / space alternating)
            </label>
            <textarea
              id="codec-raw"
              rows={5}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              className="w-full px-3 py-2.5 text-xs font-mono leading-relaxed rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{activeSample.notes}</p>
        </section>

        {/* QA Diagnostic Card */}
        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              {qa.status === 'pass' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              {qa.status === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-600" />}
              {qa.status === 'fail' && <XCircle className="w-5 h-5 text-red-600" />}
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Capture QA Status: {qa.status.toUpperCase()}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Score {qa.score}/100 · Jitter {qa.jitterPercent}% CV
                </p>
              </div>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 text-xs border-y border-slate-200 dark:border-slate-800 py-3 font-mono tabular-nums">
            <div>
              <dt className="text-slate-500 font-sans">Min / Max Pulse</dt>
              <dd className="text-slate-900 dark:text-slate-100 mt-0.5">
                {qa.minPulseUs} / {qa.maxPulseUs} µs
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 font-sans">Carrier Check</dt>
              <dd className="text-slate-900 dark:text-slate-100 mt-0.5">
                {qa.frequencyValid ? 'Valid (33–42 kHz)' : 'Out of band'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 font-sans">ElkSmart Payload</dt>
              <dd className="text-slate-900 dark:text-slate-100 mt-0.5">
                {elkSummary.encodedPayloadBytes} B ({elkSummary.usb64BytePackets} pkt)
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 font-sans">Est. USB TX Time</dt>
              <dd className="text-slate-900 dark:text-slate-100 mt-0.5">{elkSummary.estimatedTxMs} ms</dd>
            </div>
          </dl>

          {qa.issues.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-amber-800 dark:text-amber-300 list-disc pl-4">
              {qa.issues.map((issue, i) => (
                <li key={i}>{issue}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              No timing anomalies, ambient glare spikes, or clipped edges detected.
            </p>
          )}

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{qa.recommendation}</p>

          {/* Conservative Capture Recovery (capture.py policy) */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Conservative Capture Recovery
              </span>
              <span
                className={`font-mono font-medium whitespace-nowrap ${
                  recovery.state === 'usable'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : recovery.state === 'recovered_nec'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-700 dark:text-red-400'
                }`}
              >
                {recovery.state === 'usable'
                  ? 'Usable'
                  : recovery.state === 'recovered_nec'
                    ? `Recovered NEC (${recovery.usablePulses.length}/${rawWithZeros.length} edges)`
                    : 'Invalid — re-learn'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {recovery.reason}
            </p>
          </div>
        </section>
      </div>

      {/* Encoded Output Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Pronto Hex (Format 0000)
            </h2>
            <button
              type="button"
              onClick={() => copyText('pronto', prontoHex)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copiedKey === 'pronto' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'pronto' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all max-h-48">
            {prontoHex || 'Enter valid raw microsecond pulses above.'}
          </pre>
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs space-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              ElkSmart Bulk Transfer Preview (first 20 bytes)
            </p>
            <p className="font-mono text-[11px] text-teal-700 dark:text-teal-400 break-all">
              {elkSummary.previewHex}
            </p>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800" role="tablist" aria-label="Export format preview">
              {[
                { id: 'flipper', label: 'Flipper .ir' },
                { id: 'lirc', label: 'LIRC' },
                { id: 'irplus', label: 'IRPLUS' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={exportTab === tab.id}
                  onClick={() => setExportTab(tab.id as 'flipper' | 'lirc' | 'irplus')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    exportTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {exportTab === 'flipper' && (
                <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setFlipperMode('raw')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                      flipperMode === 'raw' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white' : 'text-slate-500'
                    }`}
                  >
                    Raw
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipperMode('parsed')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                      flipperMode === 'parsed' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white' : 'text-slate-500'
                    }`}
                  >
                    Parsed
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => copyText(exportTab, activeExportText)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedKey === exportTab ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === exportTab ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <pre className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-words max-h-60">
            {activeExportText}
          </pre>
        </section>
      </div>
    </div>
  );
}
