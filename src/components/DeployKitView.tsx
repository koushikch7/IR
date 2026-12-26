import { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, Download, FileCode2, Search } from 'lucide-react';
import { DEPLOY_KIT_FILES } from '../data/deployKit';
import { EnterpriseEnhancement } from '../data/enhancements';

interface DeployKitViewProps {
  enhancements: EnterpriseEnhancement[];
  adoptedIds: string[];
}

interface BundleFile {
  relPath: string;
  content: string;
}

type CategoryFilter = 'all' | 'docs' | 'app' | 'tests' | 'prototype';

function categorizeFile(relPath: string): Exclude<CategoryFilter, 'all'> {
  if (relPath.startsWith('docs/') || relPath.endsWith('.md')) return 'docs';
  if (relPath.startsWith('tests/') || relPath.includes('test_')) return 'tests';
  if (relPath === 'Dockerfile' || relPath === 'docker-compose.yml' || relPath.startsWith('scripts/')) {
    return 'prototype';
  }
  return 'app';
}

export function DeployKitView({ enhancements, adoptedIds }: DeployKitViewProps) {
  const [bundleFiles, setBundleFiles] = useState<BundleFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePath, setActivePath] = useState('docs/OPERATIONS.md');
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');

  useEffect(() => {
    let alive = true;
    fetch('/api/proxmox-files')
      .then((r) => r.json())
      .then((data) => {
        if (!alive) return;
        const files: BundleFile[] = Array.isArray(data?.files) ? data.files : [];
        if (files.length > 0) {
          setBundleFiles(files);
          const preferred =
            files.find((f) => f.relPath === 'docs/OPERATIONS.md') ??
            files.find((f) => f.relPath === 'README.md') ??
            files[0];
          setActivePath(preferred.relPath);
        } else {
          setBundleFiles(DEPLOY_KIT_FILES.map((f) => ({ relPath: f.path, content: f.content })));
          setActivePath(DEPLOY_KIT_FILES[0].path);
        }
      })
      .catch(() => {
        if (!alive) return;
        setBundleFiles(DEPLOY_KIT_FILES.map((f) => ({ relPath: f.path, content: f.content })));
        setActivePath(DEPLOY_KIT_FILES[0].path);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bundleFiles.filter((f) => {
      if (category !== 'all' && categorizeFile(f.relPath) !== category) return false;
      if (q && !f.relPath.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [bundleFiles, category, query]);

  const activeFile = bundleFiles.find((f) => f.relPath === activePath) ?? filteredFiles[0] ?? bundleFiles[0];

  async function handleCopy() {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  function downloadSingleFile() {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.relPath.split('/').pop() || 'file.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleExportBlueprint() {
    const adopted = enhancements.filter((e) => adoptedIds.includes(e.id));
    const lines = [
      '# IR Console — Hardened Architecture Blueprint',
      `Adopted Controls: ${adopted.length}/${enhancements.length}`,
      '',
      ...adopted.map(
        (e) =>
          `- **[${e.priority} · ${e.milestone}] ${e.title}** (${e.category})\n  - Upgrade: ${e.enterpriseUpgrade}`,
      ),
    ];
    const blob = new Blob([lines.join('\n\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ir-console-blueprint.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Deploy Kit &amp; CT108 Docs
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Browse the live <code className="font-mono text-xs">proxmox-ir-server</code> source, operator guides, offline tests, and downloadable archive — separating the verified CT108 topology from prototype Docker examples.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/download/proxmox-server.zip"
            download="ocustar-ir-server.zip"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Server Bundle (.zip)
          </a>
          <button
            type="button"
            onClick={handleExportBlueprint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Export Checklist (.md)
          </button>
        </div>
      </div>

      {/* Verified CT108 vs Prototype Topology Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 border-y border-slate-200 dark:border-slate-800 py-5">
        <div className="space-y-1">
          <p className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-400">CT108 Production Path</p>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            HTTPS proxy → CT108 <code className="font-mono text-[11px]">:18080</code> → <code className="font-mono text-[11px]">ir-web.socket</code> → private Unix socket → <code className="font-mono text-[11px]">ircontrol.service</code> with serial-specific USB mapping (<code className="font-mono text-[11px]">045c:0131</code>).
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono font-semibold text-teal-700 dark:text-teal-400">Mock &amp; Offline Tests</p>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Run <code className="font-mono text-[11px]">tests/editor.py</code>, <code className="font-mono text-[11px]">button_names.py</code>, <code className="font-mono text-[11px]">google_devices.py</code>, <code className="font-mono text-[11px]">google_link.py</code>, and <code className="font-mono text-[11px]">test_studio_local.py</code> with throwaway DBs.
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono font-semibold text-amber-700 dark:text-amber-400">Prototype Reference Only</p>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <code className="font-mono text-[11px]">Dockerfile</code>, <code className="font-mono text-[11px]">docker-compose.yml</code>, and <code className="font-mono text-[11px]">scripts/proxmox_setup.sh</code> are prototype examples — do not run all-USB passthrough scripts on CT108.
          </p>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800" role="group" aria-label="Filter bundle files">
          {([
            ['all', 'All files'],
            ['docs', 'Docs'],
            ['app', 'Controller app'],
            ['tests', 'Tests'],
            ['prototype', 'Prototype'],
          ] as Array<[CategoryFilter, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-100 cursor-pointer whitespace-nowrap ${
                category === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="relative flex items-center w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter file paths…"
            aria-label="Filter bundle file paths"
            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <nav
          className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 max-h-[600px] overflow-y-auto"
          aria-label="Live controller repository files"
        >
          {loading ? (
            <div className="p-5 text-xs text-slate-500">Loading repository files…</div>
          ) : filteredFiles.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">No files match the current filter.</div>
          ) : (
            filteredFiles.map((file) => {
              const selected = file.relPath === activeFile?.relPath;
              const kind = categorizeFile(file.relPath);
              return (
                <button
                  key={file.relPath}
                  type="button"
                  onClick={() => setActivePath(file.relPath)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileCode2 className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-mono truncate">{file.relPath}</span>
                  </span>
                  {kind === 'prototype' && (
                    <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400 shrink-0">
                      proto
                    </span>
                  )}
                </button>
              );
            })
          )}
        </nav>

        <section className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {activeFile && (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h2 className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-50 truncate">
                    proxmox-ir-server/{activeFile.relPath}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={downloadSingleFile}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Save File
                  </button>
                </div>
              </div>
              <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto max-h-[540px]">
                {activeFile.content}
              </pre>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
