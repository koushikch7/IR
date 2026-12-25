import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Download, FileCode2 } from 'lucide-react';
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

export function DeployKitView({ enhancements, adoptedIds }: DeployKitViewProps) {
  const [bundleFiles, setBundleFiles] = useState<BundleFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePath, setActivePath] = useState('README.md');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/proxmox-files')
      .then((r) => r.json())
      .then((data) => {
        if (!alive) return;
        const files: BundleFile[] = Array.isArray(data?.files) ? data.files : [];
        if (files.length > 0) {
          setBundleFiles(files);
          const readme = files.find((f) => f.relPath === 'README.md') ?? files[0];
          setActivePath(readme.relPath);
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

  const activeFile = bundleFiles.find((f) => f.relPath === activePath) ?? bundleFiles[0];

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
      '# Ocrustar Studio — Hardened Enterprise IR Blueprint',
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
    a.download = 'ocustar-enterprise-blueprint.md';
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
            Runnable Proxmox Container Bundle
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Complete Docker + FastAPI + SQLite WAL + ElkSmart USB TX/RX + Google Home OAuth/Fulfillment project—pre-seeded with Projector, boAt Speaker (Bass/Treble/EQ), Ceiling Fan, and future Bluetooth transport support.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/download/proxmox-server.zip"
            download="ocustar-ir-server.zip"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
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

      {/* Quick Start 3-Step Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 border-y border-slate-200 dark:border-slate-800 py-5">
        <div className="space-y-1">
          <p className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-400">Step 01 · Proxmox Host</p>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Unzip and run <code className="font-mono text-[11px]">./scripts/proxmox_setup.sh 030820250001</code>, then add the printed <code className="font-mono text-[11px]">lxc.cgroup2</code> &amp; USB bind-mount lines to your LXC config.
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-400">Step 02 · Start Container</p>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Copy <code className="font-mono text-[11px]">.env.example</code> to <code className="font-mono text-[11px]">.env</code>, set passwords &amp; Google OAuth keys, and run <code className="font-mono text-[11px]">docker compose up -d --build</code>.
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-400">Step 03 · Learn &amp; Voice</p>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Click <strong>Learn IR</strong> on your Projector, boAt Speaker Bass Up/Down, and Fan buttons, link Google Home via HTTPS, and speak any button name.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <nav
          className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 max-h-[600px] overflow-y-auto"
          aria-label="Runnable Proxmox server files"
        >
          {loading ? (
            <div className="p-5 text-xs text-slate-500">Loading bundle files...</div>
          ) : (
            bundleFiles.map((file) => {
              const selected = file.relPath === activeFile?.relPath;
              return (
                <button
                  key={file.relPath}
                  type="button"
                  onClick={() => setActivePath(file.relPath)}
                  className={`w-full text-left px-4 py-3 flex items-center gap-2.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <FileCode2 className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-mono truncate">{file.relPath}</span>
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
                    ocustar-ir-server/{activeFile.relPath}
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
