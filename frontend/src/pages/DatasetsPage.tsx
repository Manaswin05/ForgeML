import { useState, useEffect, useRef } from 'react';
import {
  Search,
  ExternalLink,
  Download,
  Globe,
  Database,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Sliders,
  BarChart3,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiService } from '../api';
import type { DatasetSearchResult, UploadResponse } from '../api';
import { Panel, Badge, EmptyState } from '../components/UiPrimitives';
import { useToast } from '../components/toast';

interface DatasetsPageProps {
  apiOnline: boolean;
  onLoad: () => Promise<void> | void;
}

type SourceFilter = 'all' | 'curated' | 'openml' | 'external';

const QUICK_SEARCH_TAGS = ['titanic', 'iris', 'weather', 'housing', 'diabetes', 'churn'];

function buildPlatformSearchLinks(rawQuery: string): DatasetSearchResult[] {
  const q = rawQuery.trim();
  if (!q) return [];
  const encoded = encodeURIComponent(q);
  return [
    {
      name: `Search Kaggle for '${q}'`,
      repository: 'kaggle.com',
      url: '',
      source: 'Kaggle',
      html_url: `https://www.kaggle.com/search?q=${encoded}+in%3Adatasets`,
      is_external: true,
    },
    {
      name: `Search Google Dataset Search for '${q}'`,
      repository: 'datasetsearch.research.google.com',
      url: '',
      source: 'Google Dataset Search',
      html_url: `https://datasetsearch.research.google.com/search?query=${encoded}`,
      is_external: true,
    },
    {
      name: `Search Hugging Face Datasets for '${q}'`,
      repository: 'huggingface.co',
      url: '',
      source: 'Hugging Face',
      html_url: `https://huggingface.co/datasets?search=${encoded}`,
      is_external: true,
    },
    {
      name: `Search GitHub for '${q}'`,
      repository: 'github.com',
      url: '',
      source: 'GitHub Repositories',
      html_url: `https://github.com/search?q=${encoded}+dataset&type=repositories`,
      is_external: true,
    },
  ];
}

export default function DatasetsPage({ apiOnline, onLoad }: DatasetsPageProps) {
  const [query, setQuery] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [results, setResults] = useState<DatasetSearchResult[]>([]);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [loading, setLoading] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loadedInfo, setLoadedInfo] = useState<{
    name: string;
    data: UploadResponse;
  } | null>(null);
  const [customUrl, setCustomUrl] = useState('');
  const navigate = useNavigate();
  const { addToast } = useToast();
  const hasFetchedRef = useRef(false);
  const queryRef = useRef(query);
  queryRef.current = query;

  const search = async (q = query) => {
    const trimmed = q.trim();
    setActiveSearchQuery(trimmed);
    setLoading(true);
    setError('');
    try {
      const res = await apiService.searchDatasets(trimmed);
      setResults(res.data.results);
      hasFetchedRef.current = true;
    } catch {
      // Fall back to direct platform links when backend is unreachable
      setResults(buildPlatformSearchLinks(trimmed));
      setError(
        apiOnline
          ? 'Failed to query OpenML catalog; direct platform search links are shown below.'
          : 'Backend API offline — showing direct external platform links below.'
      );
      addToast('Could not reach backend search endpoint', 'warning');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!apiOnline || hasFetchedRef.current) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    apiService
      .searchDatasets(queryRef.current)
      .then((res) => {
        if (!cancelled) {
          setResults(res.data.results);
          hasFetchedRef.current = true;
        }
      })
      .catch(() => {
        if (!cancelled) setError('Failed to search datasets');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiOnline]);

  const loadDataset = async (url: string, name: string) => {
    setLoadingUrl(url);
    setError('');
    try {
      const res = await apiService.loadDatasetFromUrl(url, name);
      setLoadedInfo({ name, data: res.data });
      await onLoad();
      addToast(`Loaded ${name} (${res.data.info.rows.toLocaleString()} rows)`, 'success');
    } catch (e: any) {
      const msg = e?.response?.data?.detail || `Failed to load ${name}`;
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setLoadingUrl(null);
    }
  };

  const loadCustomUrl = () => {
    if (customUrl.trim()) {
      const derived = customUrl.trim().split('?')[0].split('/').pop() || 'custom_dataset.csv';
      loadDataset(customUrl.trim(), derived);
    }
  };

  // Guarantee external platform links exist for any searched query
  const effectiveResults = (() => {
    const q = activeSearchQuery || query.trim();
    if (!q || results.some((r) => r.is_external)) return results;
    return [...results, ...buildPlatformSearchLinks(q)];
  })();

  const filteredResults = effectiveResults.filter((item) => {
    if (sourceFilter === 'curated') return item.source === 'GitHub (Curated)';
    if (sourceFilter === 'openml') return item.source === 'OpenML Public Datasets';
    if (sourceFilter === 'external') return Boolean(item.is_external);
    return true;
  });

  const liveExternalLinks = buildPlatformSearchLinks(query || activeSearchQuery);

  return (
    <div className="fade-in flex flex-col gap-5">
      {/* Header */}
      <div className="border-b border-[#262626] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">Dataset Store</h2>
          <p className="text-xs text-[#8e9192] mt-1 font-mono">
            Search OpenML &amp; curated CSVs, jump directly to Kaggle / Google / Hugging Face / GitHub, or load any CSV URL
          </p>
        </div>
        <Badge tone="muted">{filteredResults.length} RESULTS</Badge>
      </div>

      {/* Search & URL Import Panel */}
      <Panel title="Repository Search & Direct URL Import" icon={<Search size={14} />}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8e9192]" />
              <input
                className="w-full bg-[#0e0e0e] border border-[#262626] rounded pl-9 pr-3 py-2 font-mono text-xs text-white placeholder:text-[#8e9192] focus:outline-none focus:border-white"
                placeholder="Search any dataset topic (e.g. skintone, titanic, housing, churn)..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && search(query)}
              />
            </div>
            <button
              onClick={() => search(query)}
              disabled={loading}
              className="px-4 py-2 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {loading ? (
                <span className="w-3.5 h-3.5 border-2 border-[#141313]/30 border-t-[#141313] rounded-full animate-spin" />
              ) : (
                <Search size={13} />
              )}
              Search
            </button>
          </div>

          {/* Quick Search Chips & Instant Platform Shortcuts */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] text-[#8e9192] mr-1">Try searching:</span>
              {QUICK_SEARCH_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setQuery(tag);
                    search(tag);
                  }}
                  className="px-2.5 py-0.5 rounded-full border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] hover:border-[#444748] font-mono text-[11px] text-[#c4c7c8] hover:text-white transition-colors"
                >
                  {tag}
                </button>
              ))}
            </div>

            {liveExternalLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[10px] text-[#8e9192] uppercase">
                  Direct to:
                </span>
                {liveExternalLinks.map((link) => (
                  <a
                    key={link.source}
                    href={link.html_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#262626] bg-[#0e0e0e] hover:bg-[#2a2a2a] font-mono text-[10px] text-white transition-colors"
                  >
                    {link.source === 'Google Dataset Search'
                      ? 'Google'
                      : link.source === 'GitHub Repositories'
                      ? 'GitHub'
                      : link.source}
                    <ExternalLink size={10} />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Custom CSV URL */}
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center pt-1 border-t border-[#262626]/70">
            <div className="relative flex-1">
              <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8e9192]" />
              <input
                className="w-full bg-[#0e0e0e] border border-[#262626] rounded pl-9 pr-3 py-2 font-mono text-xs text-white placeholder:text-[#8e9192] focus:outline-none focus:border-white"
                placeholder="Or paste a raw CSV URL (https://raw.githubusercontent.com/...)"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadCustomUrl()}
              />
            </div>
            <button
              onClick={loadCustomUrl}
              disabled={!customUrl.trim() || Boolean(loadingUrl)}
              className="px-4 py-2 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] text-white font-mono text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
            >
              <Download size={13} />
              Load URL
            </button>
          </div>
        </div>
      </Panel>

      {/* Alerts */}
      {error && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded px-4 py-3 text-xs font-mono text-amber-300 flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" />
          {error}
        </div>
      )}

      {loadedInfo && (
        <div className="bg-[#141313] border border-emerald-500/35 rounded p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 fade-in">
          <div className="flex items-start gap-3">
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-mono text-xs font-semibold text-white">
                Loaded {loadedInfo.name}
              </div>
              <div className="font-mono text-[11px] text-[#8e9192] mt-0.5">
                {loadedInfo.data.info.rows.toLocaleString()} rows · {loadedInfo.data.info.columns} columns ·{' '}
                {loadedInfo.data.info.memory_usage_mb.toFixed(2)} MB
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => navigate('/')}
              className="px-3 py-1.5 rounded border border-[#262626] bg-[#201f1f] hover:bg-[#2a2a2a] font-mono text-[11px] text-white transition-colors"
            >
              Inspect Data
            </button>
            <button
              onClick={() => navigate('/analysis')}
              className="px-3 py-1.5 rounded border border-[#262626] bg-[#201f1f] hover:bg-[#2a2a2a] font-mono text-[11px] text-white flex items-center gap-1.5 transition-colors"
            >
              <BarChart3 size={12} />
              Analyze
            </button>
            <button
              onClick={() => navigate('/train')}
              className="px-3 py-1.5 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Sliders size={12} />
              Train Pipeline
              <ArrowRight size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-[#141313] border border-[#262626] rounded p-1 gap-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'curated', label: 'GitHub Curated' },
              { id: 'openml', label: 'OpenML' },
              { id: 'external', label: 'External Platforms' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSourceFilter(tab.id)}
              className={`px-3 py-1 rounded font-mono text-[11px] transition-colors ${
                sourceFilter === tab.id
                  ? 'bg-white text-[#141313] font-semibold'
                  : 'text-[#8e9192] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] text-[#8e9192]">
          Showing {filteredResults.length} entries
        </span>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="bg-[#201f1f] border border-[#262626] rounded p-14 flex flex-col items-center justify-center gap-3">
          <div className="w-7 h-7 border-2 border-[#353434] border-t-white rounded-full animate-spin" />
          <div className="font-mono text-xs text-[#8e9192]">Querying dataset repositories...</div>
        </div>
      ) : filteredResults.length === 0 ? (
        <EmptyState
          icon={<Database size={20} />}
          title="No Datasets Matched"
          description="Try searching a keyword above to query OpenML and generate direct links to Kaggle, Google Dataset Search, Hugging Face, and GitHub."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredResults.map((item, i) => {
            const isLoadingThis = loadingUrl === item.url;
            const sourceTone =
              item.source === 'GitHub (Curated)'
                ? 'success'
                : item.source === 'OpenML Public Datasets'
                ? 'info'
                : 'muted';

            return (
              <div
                key={`${item.name}-${item.repository}-${i}`}
                className="bg-[#201f1f] border border-[#262626] hover:border-[#444748] rounded p-4 flex items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded border border-[#262626] bg-[#141313] flex items-center justify-center text-[#c4c7c8] shrink-0">
                    {item.is_external ? <Globe size={15} /> : <Database size={15} />}
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-white truncate">
                      {item.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <Badge tone={sourceTone}>{item.source}</Badge>
                      <span className="font-mono text-[11px] text-[#8e9192] truncate">
                        {item.is_external ? `External Search · ${item.repository}` : item.repository}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.is_external ? (
                    <a
                      href={item.html_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded border border-[#444748] bg-[#141313] hover:bg-white hover:text-[#141313] text-white font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      Open Website
                      <ExternalLink size={12} />
                    </a>
                  ) : (
                    <>
                      <a
                        href={item.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] text-[#c4c7c8] hover:text-white transition-colors"
                        title="View source"
                      >
                        <ExternalLink size={13} />
                      </a>
                      {item.url && (
                        <button
                          onClick={() => loadDataset(item.url, item.name)}
                          disabled={Boolean(loadingUrl)}
                          className="px-3 py-1.5 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          {isLoadingThis ? (
                            <span className="w-3 h-3 border-2 border-[#141313]/30 border-t-[#141313] rounded-full animate-spin" />
                          ) : (
                            <Download size={12} />
                          )}
                          {isLoadingThis ? 'Loading' : 'Load'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
