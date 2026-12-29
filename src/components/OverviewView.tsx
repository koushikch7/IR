import { ArrowRight, CheckCircle2, Cpu, ShieldCheck, Layers, Radio } from 'lucide-react';
import { EnterpriseEnhancement } from '../data/enhancements';

export type NavSection =
  | 'overview'
  | 'enhancements'
  | 'remote'
  | 'codec'
  | 'ai-studio'
  | 'google-home'
  | 'deploy-kit';

interface OverviewViewProps {
  enhancements: EnterpriseEnhancement[];
  adoptedIds: string[];
  onNavigate: (section: NavSection) => void;
}

const HARDWARE_SPECS = [
  { label: 'Target Hardware', value: 'ELKSMART / Ocrustar 7th Gen USB-C IR Blaster (D552)' },
  { label: 'USB IDs & Endpoints', value: 'VID 045c · PID 0131 · Endpoints 02 OUT / 82 IN (64 B)' },
  { label: 'Serial & Mapping', value: 'Serial 030820250001 · Private serial-specific USB dir' },
  { label: 'Driver Model', value: 'Pinned PyUSB OcrustarDevice (MIT commit 97016e97)' },
  { label: 'CT108 Runtime', value: 'Nginx HTTPS → :18080 → ir-web.socket → ircontrol.service' },
  { label: 'Portable Exports', value: 'Full JSON + Flipper .ir + LIRC .lircd.conf + IRPLUS .irplus' },
];

const ARCHITECTURE_LAYERS = [
  {
    step: '01',
    title: 'Zero-Build Controller & Voice Edges',
    detail: 'Authenticated light/dark IR Console UI, Google Cloud-to-cloud OAuth (Basic or form auth), and /api/v1/google/fulfillment.',
  },
  {
    step: '02',
    title: 'Studio Drafts & Conservative Capture QA',
    detail: 'Grid layout drafts with Undo/Redo, unsaved-draft guards, zero-length pulse rejection, and intact leading NEC frame recovery.',
  },
  {
    step: '03',
    title: 'Hardware Abstraction & Hotplug Watcher',
    detail: 'IRTransceiverPort with per-bus asyncio.Lock, thermal burst limiter, and inode/devnum USB replug watcher.',
  },
  {
    step: '04',
    title: 'Pinned Driver & SQLite WAL Storage',
    detail: 'Pinned ocrustar_pinned.py adapter + runtime usb_pids.yaml + /var/lib/ircontrol/live.db (online backup safe).',
  },
];

export function OverviewView({ enhancements, adoptedIds, onNavigate }: OverviewViewProps) {
  const totalCount = enhancements.length;
  const adoptedCount = enhancements.filter((e) => adoptedIds.includes(e.id)).length;
  const criticalTotal = enhancements.filter((e) => e.priority === 'Critical').length;
  const criticalAdopted = enhancements.filter(
    (e) => e.priority === 'Critical' && adoptedIds.includes(e.id),
  ).length;
  const progressPct = totalCount > 0 ? Math.round((adoptedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-10">
      {/* Top Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
              Proxmox CT108 · Pinned D552 USB Driver · Socket-Proxy Architecture
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight [text-wrap:balance]">
              IR Console &amp; Design Studio
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              Architecture workbench and simulator aligned with your live CT108 Python controller — covering ELKSMART 045c:0131 hardware, conservative NEC capture recovery, one-way Google Home discovery, and portable remote exports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('deploy-kit')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              Open Deploy Kit &amp; Docs
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('enhancements')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Review 18 Upgrades
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 relative min-h-[240px]">
          <img
            src="/src/assets/images/hardware_ir_blaster_1798202125460.jpg"
            alt="Compact matte-black anodized USB-C smart infrared blaster dongle representing the ElkSmart / Ocrustar 7th Gen hardware"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent p-4 space-y-0.5">
            <p className="text-[11px] sm:text-xs text-slate-200 font-mono tabular-nums">
              ELKSMART 045c:0131 · <span className="whitespace-nowrap">D552 · S/N 030820250001</span>
            </p>
            <p className="text-xs sm:text-sm font-medium text-white">
              Pinned PyUSB driver · Endpoints 02 OUT / 82 IN
            </p>
          </div>
        </div>
      </section>

      {/* Full-Width Key Adoption Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="py-5 pr-6 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Upgrades Adopted</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
            {adoptedCount}/{totalCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{progressPct}% of hardened baseline</p>
        </div>
        <div className="py-5 pl-4 lg:px-6 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Critical Controls</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
            {criticalAdopted}/{criticalTotal}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Security, USB, AI & HVAC safety</p>
        </div>
        <div className="py-5 pr-6 lg:px-6 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Live Topology</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
            CT108
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Socket proxy · Unprivileged</p>
        </div>
        <div className="py-5 pl-4 lg:pl-6 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Export Formats</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
            4 Formats
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">JSON · .ir · LIRC · IRPLUS</p>
        </div>
      </section>

      {/* Two-Column Baseline Table + Hexagonal Layers */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
              Verified Hardware & Host Baseline
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Verified CT108</span>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {HARDWARE_SPECS.map((row) => (
                  <tr key={row.label}>
                    <th
                      scope="row"
                      className="text-left font-medium text-slate-600 dark:text-slate-400 py-3 px-4 w-44 align-top bg-slate-50/70 dark:bg-slate-950/40"
                    >
                      {row.label}
                    </th>
                    <td className="py-3 px-4 text-slate-900 dark:text-slate-100 font-mono text-xs leading-relaxed">
                      {row.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
              Controller Architecture Layers
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Ports &amp; Adapters</span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
            {ARCHITECTURE_LAYERS.map((layer) => (
              <div key={layer.step} className="p-4 flex gap-4">
                <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums pt-0.5 shrink-0">
                  {layer.step}
                </span>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {layer.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {layer.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Workbench Shortcuts */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Interactive Engineering Workbench
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('remote')}
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600 dark:hover:border-teal-500 transition-colors cursor-pointer space-y-2"
          >
            <Radio className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Remote Console</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Test remotes, run Movie Mode macros, and export JSON, Flipper .ir, LIRC, or IRPLUS files.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('codec')}
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600 dark:hover:border-teal-500 transition-colors cursor-pointer space-y-2"
          >
            <Cpu className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Signal Codec &amp; Recovery</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Convert Raw µs, Pronto Hex, Flipper .ir, and test conservative NEC tail recovery.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ai-studio')}
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600 dark:hover:border-teal-500 transition-colors cursor-pointer space-y-2"
          >
            <Layers className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">AI Remote Studio</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Identify remotes from photos or IR pulse fingerprints and run room alignment checks.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('google-home')}
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600 dark:hover:border-teal-500 transition-colors cursor-pointer space-y-2"
          >
            <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Google Home &amp; MCP</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Inspect CT108 one-way appliance discovery, button scenes, and count-only SYNC diagnostics.
            </p>
          </button>
        </div>
      </section>

      {/* Recommended Next Step Callout */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Verified CT108 Deployment Notes
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Do not run legacy all-USB-bus passthrough scripts on CT108. Keep only the serial-specific USB mapping, back up SQLite with the online backup API, and review docs/OPERATIONS.md inside Deploy Kit &amp; Docs.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('deploy-kit')}
          className="px-4 py-2 text-xs font-medium text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open Operations Docs
        </button>
      </section>
    </div>
  );
}
