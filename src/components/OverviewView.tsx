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
  { label: 'Target Hardware', value: 'ELKSMART / Ocrustar 7th Gen (2026) USB-C IR Blaster' },
  { label: 'USB Vendor & Serial', value: 'VID 045c · Serial 030820250001 · Full-Speed (12 Mb/s)' },
  { label: 'Power Envelope', value: 'Bus-powered, 500 mA ceiling (safe on shared controller)' },
  { label: 'USB Interface', value: 'Vendor-specific "iAP Interface" · 2 × 64-byte bulk endpoints' },
  { label: 'Kernel / Driver Model', value: 'No /dev/lirc0 · User-space pyusb / libusb via vendor submodule' },
  { label: 'Host Deployment', value: 'Proxmox VE → udev plugdev + autosuspend off → LXC → Docker' },
];

const ARCHITECTURE_LAYERS = [
  {
    step: '01',
    title: 'Client & Edge Interfaces',
    detail: 'Touch PWA, Google Home Cloud-to-Cloud Fulfillment (OAuth 2.0 + PKCE), and scoped /mcp SSE endpoint.',
  },
  {
    step: '02',
    title: 'Core Domain & Safety Engine',
    detail: 'Virtual State Tracking, Parametric AC Encoder, Idempotency Cache, Dead-Letter Queue, and Signal QA.',
  },
  {
    step: '03',
    title: 'Hardware Abstraction Port',
    detail: 'Typed IRTransceiverPort interface with per-bus asyncio.Lock and token-bucket thermal burst limiter.',
  },
  {
    step: '04',
    title: 'Read-Only Vendor & Data Layer',
    detail: 'Untouched vendor/ocrustar_usb_ir submodule + runtime usb_pids.yaml + read-only SQLite FTS5 IRDB.',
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
            <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
              Proxmox LXC · Single-Container Blueprint · Upstream-Safe Architecture
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight [text-wrap:balance]">
              Unified AI-Equipped IR Remote Platform
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              An enterprise-hardened architecture workspace extending your Ocrustar 7th Gen USB-C IR specification with production security controls, parametric HVAC encoding, Google Home fulfillment simulation, and a ready-to-deploy Milestone 1 kit.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('enhancements')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              Review 18 Enterprise Upgrades
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('deploy-kit')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Proxmox Deploy Kit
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
              ELKSMART USB-C · VID 045c · <span className="whitespace-nowrap">S/N 030820250001</span>
            </p>
            <p className="text-xs sm:text-sm font-medium text-white">
              Direct user-space libusb bulk control (no kernel LIRC driver)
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
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Target Footprint</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
            1 Container
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Read-only rootfs · Non-root</p>
        </div>
        <div className="py-5 pl-4 lg:pl-6 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Deploy Milestones</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
            M1 – M4
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">6 Milestone 1 files ready</p>
        </div>
      </section>

      {/* Two-Column Baseline Table + Hexagonal Layers */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
              Verified Hardware & Host Baseline
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">From Master Spec</span>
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
              Upstream-Safe Hexagonal Layers
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Ports & Adapters</span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
            {ARCHITECTURE_LAYERS.map((layer) => (
              <div key={layer.step} className="p-4 flex gap-4">
                <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums pt-0.5 shrink-0">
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
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-600 dark:hover:border-sky-500 transition-colors cursor-pointer space-y-2"
          >
            <Radio className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Remote Console</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Test discrete vs. toggle power, Movie Mode macros, and virtual state drift tracking.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('codec')}
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-600 dark:hover:border-sky-500 transition-colors cursor-pointer space-y-2"
          >
            <Cpu className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Signal Codec & QA</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Convert Raw µs, Pronto Hex, Flipper .ir, and ElkSmart frames with jitter analysis.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ai-studio')}
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-600 dark:hover:border-sky-500 transition-colors cursor-pointer space-y-2"
          >
            <Layers className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">AI Remote Studio</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Identify remotes from photos or IR pulse fingerprints and run room alignment checks.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('google-home')}
            className="text-left p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-600 dark:hover:border-sky-500 transition-colors cursor-pointer space-y-2"
          >
            <ShieldCheck className="w-5 h-5 text-sky-700 dark:text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Google Home & MCP</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Simulate SYNC, QUERY, and EXECUTE payloads plus OAuth PKCE & scoped MCP tools.
            </p>
          </button>
        </div>
      </section>

      {/* Recommended Next Step Callout (hairline all-around, no thick left border) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Recommended Execution Order
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Lock in the Critical USB, Docker non-root, and OAuth hardening upgrades first, then verify live RX/TX on Proxmox using the bundled Milestone 1 kit before adding AI and Google Home fulfillment.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('enhancements')}
          className="px-4 py-2 text-xs font-medium text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Configure Baseline
        </button>
      </section>
    </div>
  );
}
