import { useMemo, useState } from 'react';
import { Check, Search, Loader2, AlertCircle, Send } from 'lucide-react';
import {
  ENHANCEMENT_CATEGORIES,
  EnhancementCategory,
  EnterpriseEnhancement,
  PriorityLevel,
} from '../data/enhancements';

interface EnhancementsViewProps {
  enhancements: EnterpriseEnhancement[];
  adoptedIds: string[];
  onToggleAdopt: (id: string) => void;
  onAdoptAllCritical: () => void;
}

interface AdvisorResult {
  summary: string;
  riskLevel: 'Low' | 'Moderate' | 'High';
  recommendations: Array<{
    title: string;
    action: string;
    verificationCheck: string;
  }>;
  configSnippet: string;
}

const PRIORITY_STYLE: Record<PriorityLevel, string> = {
  Critical: 'text-red-700 dark:text-red-400',
  High: 'text-amber-700 dark:text-amber-400',
  Recommended: 'text-teal-700 dark:text-teal-400',
};

export function EnhancementsView({
  enhancements,
  adoptedIds,
  onToggleAdopt,
  onAdoptAllCritical,
}: EnhancementsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | EnhancementCategory>('All');
  const [selectedPriority, setSelectedPriority] = useState<'All' | PriorityLevel>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // AI Architecture Advisor state
  const [advisorQuestion, setAdvisorQuestion] = useState(
    'How should I safely expose Google Home fulfillment and /mcp from Proxmox without opening router ports?',
  );
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorError, setAdvisorError] = useState<string | null>(null);
  const [advisorResult, setAdvisorResult] = useState<AdvisorResult | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enhancements.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (selectedPriority !== 'All' && item.priority !== selectedPriority) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.originalSpecGap.toLowerCase().includes(q) ||
        item.enterpriseUpgrade.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [enhancements, selectedCategory, selectedPriority, searchQuery]);

  const adoptedCount = enhancements.filter((e) => adoptedIds.includes(e.id)).length;

  async function runArchitectureReview(e: React.FormEvent) {
    e.preventDefault();
    if (!advisorQuestion.trim()) {
      setAdvisorError('Enter a deployment, security, or hardware question first.');
      return;
    }
    setAdvisorLoading(true);
    setAdvisorError(null);
    setAdvisorResult(null);

    try {
      const pendingCriticalTitles = enhancements
        .filter((item) => item.priority === 'Critical' && !adoptedIds.includes(item.id))
        .map((item) => item.title);

      const response = await fetch('/api/ai/architecture-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: advisorQuestion.trim(),
          adoptedIds,
          pendingCriticalTitles,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || `Request failed with status ${response.status}`);
      }
      setAdvisorResult(payload.result as AdvisorResult);
    } catch (err: unknown) {
      setAdvisorError(err instanceof Error ? err.message : 'Unable to reach architecture review service.');
    } finally {
      setAdvisorLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header & Summary */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Enterprise Enhancements & Hardening Matrix
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            18 concrete industry best practices extending your original Master Specification across USB hardware safety, parametric AC codecs, OAuth 2.0/JWKS, zero-inbound networking, AI grounding, SRE backup, and UI/UX ergonomics.
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span className="text-sm font-mono tabular-nums text-slate-700 dark:text-slate-300">
            {adoptedCount} of {enhancements.length} adopted
          </span>
          <button
            type="button"
            onClick={onAdoptAllCritical}
            className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Adopt All Critical
          </button>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="space-y-3 border-y border-slate-200 dark:border-slate-800 py-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <label htmlFor="enhancement-search" className="sr-only">
              Search enterprise enhancements
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="enhancement-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search gaps, controls, OAuth, autosuspend, HVAC..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="priority-filter" className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Priority
            </label>
            <select
              id="priority-filter"
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value as 'All' | PriorityLevel)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="All">All priorities</option>
              <option value="Critical">Critical only</option>
              <option value="High">High only</option>
              <option value="Recommended">Recommended</option>
            </select>
          </div>
        </div>

        {/* Category Filter Segmented Buttons */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by category">
          <button
            type="button"
            onClick={() => setSelectedCategory('All')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              selectedCategory === 'All'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            All ({enhancements.length})
          </button>
          {ENHANCEMENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Enhancements List */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No matching enterprise controls found.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try clearing your search filter or switching back to All categories.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
          {filtered.map((item) => {
            const isAdopted = adoptedIds.includes(item.id);
            return (
              <article key={item.id} className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className={`font-semibold ${PRIORITY_STYLE[item.priority]}`}>
                        {item.priority}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Target {item.milestone}</span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                      {item.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleAdopt(item.id)}
                    aria-pressed={isAdopted}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isAdopted
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isAdopted && <Check className="w-3.5 h-3.5" />}
                    {isAdopted ? 'Adopted' : 'Mark Adopted'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-500 dark:text-slate-400">
                      Gap in Original Specification
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">{item.originalSpecGap}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-teal-700 dark:text-teal-400">
                      Recommended Enterprise Upgrade
                    </p>
                    <p className="text-slate-900 dark:text-slate-100">{item.enterpriseUpgrade}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Why it matters: </span>
                    {item.rationale}
                  </p>
                  <pre className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-words">
                    {item.implementationHint}
                  </pre>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Live AI Architecture Advisor */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Architecture Review Advisor
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Ask a specific question about your Proxmox LXC setup, OAuth threat model, IR protocol edge case, or UI workflow to get a tailored review grounded in your currently adopted controls.
          </p>
        </div>

        <form onSubmit={runArchitectureReview} className="space-y-3">
          <label htmlFor="advisor-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Deployment or architecture question
          </label>
          <textarea
            id="advisor-input"
            rows={2}
            value={advisorQuestion}
            onChange={(e) => setAdvisorQuestion(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            placeholder="Ask about udev permissions, Daikin checksums, Cloudflare Tunnel, backup schedules..."
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Analyzes against {adoptedCount} adopted controls and {enhancements.length - adoptedCount} pending items.
            </p>
            <button
              type="submit"
              disabled={advisorLoading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {advisorLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {advisorLoading ? 'Reviewing...' : 'Run Architecture Review'}
            </button>
          </div>
        </form>

        {advisorError && (
          <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{advisorError}</span>
          </div>
        )}

        {advisorResult && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-50">
                {advisorResult.summary}
              </p>
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 font-mono">
                Residual Risk: {advisorResult.riskLevel}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {advisorResult.recommendations.map((rec, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                >
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {rec.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{rec.action}</p>
                  <p className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                    Verify: {rec.verificationCheck}
                  </p>
                </div>
              ))}
            </div>

            {advisorResult.configSnippet && (
              <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto whitespace-pre-wrap">
                {advisorResult.configSnippet}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
