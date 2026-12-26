/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  Cpu,
  Download,
  Home,
  Layers,
  Menu,
  Moon,
  Radio,
  ShieldCheck,
  Sun,
  TerminalSquare,
  X,
} from 'lucide-react';
import { ENTERPRISE_ENHANCEMENTS } from './data/enhancements';
import { DEPLOY_KIT_FILES } from './data/deployKit';
import {
  applyDeviceCommand,
  INITIAL_DEVICES,
  planMacroExecution,
  QueuedIrBurst,
  SceneMacro,
  VirtualDeviceState,
} from './utils/stateEngine';
import { OverviewView, NavSection } from './components/OverviewView';
import { EnhancementsView } from './components/EnhancementsView';
import { RemoteConsoleView } from './components/RemoteConsoleView';
import { CodecLabView } from './components/CodecLabView';
import { AiStudioView } from './components/AiStudioView';
import { GoogleHomeMcpView } from './components/GoogleHomeMcpView';
import { DeployKitView } from './components/DeployKitView';

const STORAGE_ADOPTED_KEY = 'ocustar_studio_adopted_v1';
const STORAGE_THEME_KEY = 'ocustar_studio_theme_v1';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  breadcrumb: string;
  icon: typeof Home;
}> = [
  { id: 'overview', label: 'Overview', breadcrumb: 'Platform Overview', icon: Home },
  { id: 'enhancements', label: 'Enterprise Upgrades', breadcrumb: 'Enterprise Enhancements', icon: ShieldCheck },
  { id: 'remote', label: 'Remote Console', breadcrumb: 'Virtual Remote Console', icon: Radio },
  { id: 'codec', label: 'Signal Codec Lab', breadcrumb: 'Signal Codec & QA Lab', icon: Cpu },
  { id: 'ai-studio', label: 'AI Remote Studio', breadcrumb: 'AI Identification Studio', icon: Layers },
  { id: 'google-home', label: 'Google Home & MCP', breadcrumb: 'Google Home & MCP', icon: TerminalSquare },
  { id: 'deploy-kit', label: 'Deploy Kit & Docs', breadcrumb: 'Deploy Kit & CT108 Docs', icon: Download },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  const [adoptedIds, setAdoptedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_ADOPTED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fall through to defaults
    }
    return ENTERPRISE_ENHANCEMENTS.filter((e) => e.defaultAdopted).map((e) => e.id);
  });

  const [devices, setDevices] = useState<VirtualDeviceState[]>(INITIAL_DEVICES);
  const [queueLog, setQueueLog] = useState<QueuedIrBurst[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ADOPTED_KEY, JSON.stringify(adoptedIds));
    } catch {
      // ignore storage errors
    }
  }, [adoptedIds]);

  function handleToggleAdopt(id: string) {
    setAdoptedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handleAdoptAllCritical() {
    const criticalIds = ENTERPRISE_ENHANCEMENTS.filter((e) => e.priority === 'Critical').map((e) => e.id);
    setAdoptedIds((prev) => Array.from(new Set([...prev, ...criticalIds])));
  }

  function handleSendCommand(
    deviceId: string,
    command: string,
    params?: Record<string, string | number | boolean>,
  ) {
    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId) return d;
        const { next, discreteUsed, commandLabel } = applyDeviceCommand(d, command, params);
        const burst: QueuedIrBurst = {
          id: `${deviceId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          deviceId: next.id,
          deviceName: next.name,
          command: commandLabel,
          priority: 'high',
          delayBeforeMs: 0,
          protocol: next.protocol,
          discreteUsed,
          status: 'confirmed',
          timestamp: new Date().toISOString(),
        };
        setQueueLog((q) => [burst, ...q].slice(0, 30));
        return next;
      }),
    );
  }

  function handleRunMacro(macro: SceneMacro) {
    const { nextDevices, queue } = planMacroExecution(macro, devices);
    setDevices(nextDevices);
    setQueueLog((prev) => [...queue.reverse(), ...prev].slice(0, 30));
  }

  function handleResyncPower(deviceId: string) {
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId ? { ...d, powerOn: !d.powerOn, lastReconciledBy: 'manual' } : d,
      ),
    );
  }

  function handleApplyGoogleDevices(nextDevices: VirtualDeviceState[], logLabel: string) {
    setDevices(nextDevices);
    const burst: QueuedIrBurst = {
      id: `gh-${Date.now()}`,
      deviceId: 'google-home',
      deviceName: 'Google Home Fulfillment',
      command: logLabel,
      priority: 'high',
      delayBeforeMs: 0,
      protocol: 'Cloud-to-Cloud',
      discreteUsed: true,
      status: 'confirmed',
      timestamp: new Date().toISOString(),
    };
    setQueueLog((prev) => [burst, ...prev].slice(0, 30));
  }

  function handleQuickExport() {
    const adopted = ENTERPRISE_ENHANCEMENTS.filter((e) => adoptedIds.includes(e.id));
    const lines = [
      '# Ocrustar Studio — Hardened Enterprise IR Blueprint',
      `Adopted Controls: ${adopted.length}/${ENTERPRISE_ENHANCEMENTS.length}`,
      '',
      ...adopted.map((e) => `- [${e.priority}] ${e.title}: ${e.enterpriseUpgrade}`),
      '',
      '## Milestone 1 Files',
      ...DEPLOY_KIT_FILES.map((f) => `### ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``),
    ];
    const blob = new Blob([lines.join('\n\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ocustar-enterprise-blueprint.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function navigateTo(section: NavSection) {
    setActiveSection(section);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];
  const adoptedCount = ENTERPRISE_ENHANCEMENTS.filter((e) => adoptedIds.includes(e.id)).length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center">
          <button
            type="button"
            onClick={() => navigateTo('overview')}
            className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ocrustar Studio
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Baseline Adopted</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {adoptedCount}/{ENTERPRISE_ENHANCEMENTS.length}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-teal-700 dark:bg-teal-400 transition-transform origin-left"
              style={{ width: `${Math.round((adoptedCount / ENTERPRISE_ENHANCEMENTS.length) * 100)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {darkMode ? 'Light Appearance' : 'Dark Appearance'}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full flex flex-col">
            <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                Ocrustar Studio
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-3 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                {darkMode ? 'Light Appearance' : 'Dark Appearance'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm text-slate-500 dark:text-slate-400 truncate whitespace-nowrap">
              <span className="hidden sm:inline">Ocrustar Studio</span>
              <span className="hidden sm:inline mx-2" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {currentNav.breadcrumb}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleQuickExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Blueprint
          </button>
        </header>

        {/* Active Workspace Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-8 max-w-[1280px] w-full mx-auto">
          {activeSection === 'overview' && (
            <OverviewView
              enhancements={ENTERPRISE_ENHANCEMENTS}
              adoptedIds={adoptedIds}
              onNavigate={navigateTo}
            />
          )}
          {activeSection === 'enhancements' && (
            <EnhancementsView
              enhancements={ENTERPRISE_ENHANCEMENTS}
              adoptedIds={adoptedIds}
              onToggleAdopt={handleToggleAdopt}
              onAdoptAllCritical={handleAdoptAllCritical}
            />
          )}
          {activeSection === 'remote' && (
            <RemoteConsoleView
              devices={devices}
              queueLog={queueLog}
              onSendCommand={handleSendCommand}
              onRunMacro={handleRunMacro}
              onResyncPower={handleResyncPower}
            />
          )}
          {activeSection === 'codec' && <CodecLabView />}
          {activeSection === 'ai-studio' && <AiStudioView />}
          {activeSection === 'google-home' && (
            <GoogleHomeMcpView
              devices={devices}
              onApplyGoogleDevices={handleApplyGoogleDevices}
            />
          )}
          {activeSection === 'deploy-kit' && (
            <DeployKitView
              enhancements={ENTERPRISE_ENHANCEMENTS}
              adoptedIds={adoptedIds}
            />
          )}
        </main>
      </div>
    </div>
  );
}
