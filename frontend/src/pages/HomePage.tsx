import { useState, useRef, useEffect, type DragEvent } from 'react';
import {
  UploadCloud,
  Database,
  BarChart3,
  Sliders,
  Search,
  Hash,
  Tag,
  AlertTriangle,
  FileSpreadsheet,
  Sparkles,
  ArrowRight,
  Table as TableIcon,
  Info,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { apiService } from '../api';
import type { UploadResponse, ProfileResponse, SessionStatus } from '../api';
import { Panel, StatTile, Badge } from '../components/UiPrimitives';
import { useToast } from '../components/toast';

interface HomePageProps {
  status: SessionStatus | null;
  onUpload: () => Promise<void> | void;
}

const QUICK_SAMPLES = [
  {
    name: 'iris.csv',
    label: 'Iris Classification',
    meta: '150 rows · 5 cols · Multiclass',
    url: 'https://raw.githubusercontent.com/mwaskom/seaborn-data/master/iris.csv',
  },
  {
    name: 'titanic.csv',
    label: 'Titanic Survival',
    meta: '891 rows · 12 cols · Binary + Nulls',
    url: 'https://raw.githubusercontent.com/datasciencedojo/datasets/master/titanic.csv',
  },
  {
    name: 'housing.csv',
    label: 'California Housing',
    meta: '20.6k rows · 10 cols · Regression',
    url: 'https://raw.githubusercontent.com/ageron/handson-ml/master/datasets/housing/housing.csv',
  },
  {
    name: 'tips.csv',
    label: 'Restaurant Tips',
    meta: '244 rows · 7 cols · Mixed types',
    url: 'https://raw.githubusercontent.com/mwaskom/seaborn-data/master/tips.csv',
  },
];

export default function HomePage({ status, onUpload }: HomePageProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sampleLoading, setSampleLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [datasetData, setDatasetData] = useState<UploadResponse | null>(null);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [selectedCol, setSelectedCol] = useState<string>('');
  const [colFilter, setColFilter] = useState('');
  const [rowSearch, setRowSearch] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { addToast } = useToast();

  const hasData = status?.has_data;
  const datasetName = status?.dataset_name;
  const dataRows = status?.data_rows;

  // Sync with active backend session whenever Home mounts or session changes
  useEffect(() => {
    let cancelled = false;
    const syncSession = async () => {
      if (hasData === false) {
        setDatasetData(null);
        setProfile(null);
        setSelectedCol('');
        return;
      }
      if (!hasData) return;
      try {
        const [prevRes, profRes] = await Promise.all([
          apiService.getPreview(30),
          apiService.getProfile(),
        ]);
        if (!cancelled) {
          setDatasetData(prevRes.data);
          setProfile(profRes.data);
          setSelectedCol((prev) =>
            prev && profRes.data.column_names.includes(prev)
              ? prev
              : profRes.data.column_names[0] || ''
          );
        }
      } catch {
        // Ignore if session cleared concurrently
      }
    };
    syncSession();
    return () => {
      cancelled = true;
    };
  }, [hasData, datasetName, dataRows]);

  const handleFile = async (file: File) => {
    if (!file.name.match(/\.(csv|tsv|xlsx|xls)$/i)) {
      const msg = 'Unsupported file format. Please upload a .csv, .tsv, or .xlsx file.';
      setError(msg);
      addToast(msg, 'error');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiService.uploadDataset(file);
      setDatasetData(res.data);
      const profRes = await apiService.getProfile();
      setProfile(profRes.data);
      setSelectedCol(profRes.data.column_names[0] || '');
      await onUpload();
      addToast(`Loaded ${file.name} (${res.data.info.rows.toLocaleString()} rows)`, 'success');
    } catch (e: any) {
      const msg =
        e?.response?.data?.detail ||
        (!e?.response || e?.response?.status >= 502
          ? 'Cannot reach ForgeML backend API on port 8000. Run "npm run dev" and wait a few seconds.'
          : 'Failed to upload dataset');
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSampleLoad = async (sample: (typeof QUICK_SAMPLES)[number]) => {
    setError('');
    setSampleLoading(sample.name);
    try {
      const res = await apiService.loadDatasetFromUrl(sample.url, sample.name);
      setDatasetData(res.data);
      const profRes = await apiService.getProfile();
      setProfile(profRes.data);
      setSelectedCol(profRes.data.column_names[0] || '');
      await onUpload();
      addToast(`Loaded sample dataset ${sample.name}`, 'success');
    } catch (e: any) {
      const msg = e?.response?.data?.detail || `Failed to load ${sample.name}`;
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setSampleLoading(null);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const info = datasetData?.info;
  const totalMissing = profile?.missing_total ?? 0;

  const filteredCols = (info?.column_names ?? []).filter((c) =>
    c.toLowerCase().includes(colFilter.toLowerCase())
  );

  const filteredRows = (datasetData?.preview ?? []).filter((row) => {
    if (!rowSearch.trim()) return true;
    const q = rowSearch.toLowerCase();
    return Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(q));
  });

  const activeColStat = selectedCol ? profile?.column_statistics?.[selectedCol] : null;

  // ── Empty State (No Dataset Loaded) ─────────────────────────────────
  if (!datasetData && !status?.has_data) {
    return (
      <div className="fade-in flex flex-col gap-6">
        <div className="border-b border-[#262626] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-widest text-[#8e9192] mb-1">
              No-Code ML Workstation
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Ingest a dataset to begin
            </h2>
            <p className="text-sm text-[#c4c7c8] mt-1">
              Upload local tabular data to get instant column statistics, distributions, and quality diagnostics.
            </p>
          </div>
          <button
            onClick={() => navigate('/datasets')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-xs text-white transition-colors shrink-0"
          >
            <Database size={14} />
            Browse Dataset Store
          </button>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded px-4 py-3 text-xs font-mono text-red-300 flex items-center gap-2">
            <AlertTriangle size={15} className="shrink-0" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Primary Dropzone */}
          <div className="lg:col-span-7">
            <div
              onDrop={onDrop}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onClick={() => !loading && fileRef.current?.click()}
              className={`h-full min-h-[280px] rounded border border-dashed p-8 flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-white bg-[#201f1f]'
                  : 'border-[#353434] bg-[#141313] hover:border-[#8e9192] hover:bg-[#1c1b1b]'
              }`}
            >
              {loading ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-2 border-[#353434] border-t-white rounded-full animate-spin" />
                  <div className="font-mono text-xs text-white uppercase tracking-wider">
                    Parsing &amp; Profiling Dataset...
                  </div>
                </div>
              ) : (
                <>
                  <div className="w-12 h-12 rounded border border-[#262626] bg-[#201f1f] flex items-center justify-center text-[#c4c7c8] mb-4">
                    <UploadCloud size={22} />
                  </div>
                  <div className="text-base font-semibold text-white mb-1">
                    Drop CSV or TSV dataset here
                  </div>
                  <div className="font-mono text-xs text-[#8e9192] mb-5">
                    Click to browse local filesystem · Supports .csv, .tsv, .xlsx
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileRef.current?.click();
                    }}
                    className="px-4 py-2 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-xs font-semibold transition-colors"
                  >
                    Select File
                  </button>
                </>
              )}
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.tsv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleFile(file);
                }}
              />
            </div>
          </div>

          {/* Quick-Start Samples */}
          <div className="lg:col-span-5">
            <Panel
              title="Quick-Start Datasets"
              subtitle="One-click load from verified repositories"
              icon={<Sparkles size={14} />}
              className="h-full"
            >
              <div className="flex flex-col gap-2.5">
                {QUICK_SAMPLES.map((sample) => {
                  const busy = sampleLoading === sample.name;
                  return (
                    <button
                      key={sample.name}
                      onClick={() => handleSampleLoad(sample)}
                      disabled={Boolean(sampleLoading)}
                      className="w-full text-left p-3 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] hover:border-[#444748] transition-colors flex items-center justify-between gap-3 group disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <FileSpreadsheet size={14} className="text-[#8e9192] group-hover:text-white shrink-0" />
                          <span className="font-mono text-xs font-semibold text-white truncate">
                            {sample.label}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[#8e9192] mt-1">
                          {sample.meta}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] px-2.5 py-1 rounded border border-[#262626] bg-[#201f1f] text-[#c4c7c8] group-hover:bg-white group-hover:text-[#141313] transition-colors shrink-0">
                        {busy ? 'Loading...' : 'Load'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  // ── Active Dataset Dashboard (Obsidian Command Bento + Instant Description) ──
  return (
    <div className="fade-in flex flex-col gap-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#262626] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Badge tone="success">DATASET ACTIVE</Badge>
            {profile?.type_counts && (
              <Badge tone="muted">
                {profile.type_counts.numeric} NUMERIC · {profile.type_counts.categorical} CATEGORICAL
              </Badge>
            )}
            {totalMissing > 0 && <Badge tone="warning">{totalMissing} MISSING CELLS</Badge>}
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white font-mono truncate">
            {datasetData?.filename || status?.dataset_name || 'active_dataset.csv'}
          </h2>
          <p className="text-xs text-[#8e9192] mt-1 font-mono">
            Auto-profiled on upload · Click any column below to inspect distribution &amp; quartiles
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => navigate('/analysis')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-xs text-white transition-colors"
          >
            <BarChart3 size={14} />
            Full Data Description
          </button>
          <button
            onClick={() => navigate('/train')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-xs font-semibold transition-colors"
          >
            <Sliders size={14} />
            Train Model
            <ArrowRight size={13} />
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded px-4 py-2.5 text-xs font-mono text-red-300 flex items-center gap-2">
          <AlertTriangle size={14} />
          {error}
        </div>
      )}

      {/* 4-Card Bento KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile
          label="Rows"
          value={(info?.rows ?? status?.data_rows ?? 0).toLocaleString()}
          sub={info ? `${info.memory_usage_mb.toFixed(2)} MB in memory` : undefined}
        />
        <StatTile
          label="Columns"
          value={info?.columns ?? status?.data_columns ?? 0}
          sub={
            profile?.type_counts
              ? `${profile.type_counts.numeric} num · ${profile.type_counts.categorical} cat`
              : undefined
          }
        />
        <StatTile
          label="Completeness"
          value={profile ? `${profile.completeness_pct}%` : '—'}
          tone={
            profile
              ? profile.completeness_pct >= 99
                ? 'success'
                : profile.completeness_pct >= 85
                ? 'warning'
                : 'danger'
              : 'default'
          }
          sub={`${totalMissing.toLocaleString()} missing cells`}
        />
        <StatTile
          label="Duplicates"
          value={profile ? profile.duplicates.toLocaleString() : '—'}
          tone={profile && profile.duplicates > 0 ? 'warning' : 'success'}
          sub={profile && profile.duplicates === 0 ? 'All rows unique' : 'Duplicate rows found'}
        />
      </div>

      {/* Automated Dataset Insights */}
      {profile?.insights && profile.insights.length > 0 && (
        <Panel
          title="Automated Data Understanding & Readiness"
          subtitle="Detected immediately from schema, distributions, missingness, and correlations"
          icon={<Info size={14} />}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {profile.insights.map((ins, i) => {
              const Icon =
                ins.level === 'alert'
                  ? AlertCircle
                  : ins.level === 'warning'
                  ? AlertTriangle
                  : CheckCircle2;
              const colorCls =
                ins.level === 'alert'
                  ? 'border-red-500/30 bg-red-500/5 text-red-400'
                  : ins.level === 'warning'
                  ? 'border-amber-500/30 bg-amber-500/5 text-amber-400'
                  : 'border-emerald-500/25 bg-emerald-500/5 text-emerald-400';

              return (
                <div
                  key={i}
                  className={`rounded border p-3 flex items-start gap-2.5 ${colorCls}`}
                >
                  <Icon size={15} className="shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-white">
                      {ins.title}
                    </div>
                    <div className="font-mono text-[11px] text-[#c4c7c8] mt-0.5 leading-relaxed">
                      {ins.detail}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {/* Column List + Instant Column Distribution Inspector + Compact Dropzone */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Column Selector List */}
        <div className="lg:col-span-5">
          <Panel
            title="Columns"
            icon={<Tag size={14} />}
            noPadding
            className="h-[310px]"
            actions={
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-[#8e9192]" />
                  <input
                    value={colFilter}
                    onChange={(e) => setColFilter(e.target.value)}
                    placeholder="Filter..."
                    className="bg-[#0e0e0e] border border-[#262626] rounded pl-7 pr-2 py-1 font-mono text-[11px] text-white placeholder:text-[#8e9192] focus:outline-none focus:border-white w-28 sm:w-36"
                  />
                </div>
                <Badge tone="muted">
                  {filteredCols.length}/{info?.columns ?? 0}
                </Badge>
              </div>
            }
          >
            <div className="h-[255px] overflow-y-auto divide-y divide-[#262626]/60 px-2 py-1">
              {filteredCols.map((col) => {
                const stat = profile?.column_statistics?.[col];
                const dtype = info?.data_types?.[col] ?? 'unknown';
                const missing = profile?.missing_values?.[col] ?? 0;
                const isNumeric = stat?.type === 'numeric';
                const isSelected = selectedCol === col;

                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setSelectedCol(col)}
                    className={`w-full text-left flex items-center justify-between px-3 py-2 rounded transition-colors gap-3 ${
                      isSelected ? 'bg-[#2a2a2a] border border-[#444748]' : 'hover:bg-[#2a2a2a]/60 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isNumeric ? (
                        <Hash size={14} className="text-[#8e9192] shrink-0" />
                      ) : (
                        <Tag size={14} className="text-sky-400 shrink-0" />
                      )}
                      <span className="font-mono text-xs text-white truncate">{col}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {missing > 0 && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/25">
                          {stat?.missing_pct ?? 0}% null
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-[#8e9192]">{dtype}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>

        {/* Selected Column Live Distribution & Quartiles */}
        <div className="lg:col-span-4">
          <Panel
            title={selectedCol ? `Describe: ${selectedCol}` : 'Column Profile'}
            icon={<BarChart3 size={14} />}
            className="h-[310px]"
          >
            {activeColStat ? (
              <div className="flex flex-col justify-between h-full gap-3">
                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div className="bg-[#141313] border border-[#262626] rounded p-2">
                    <div className="text-[9px] uppercase text-[#8e9192]">Unique</div>
                    <div className="text-xs font-semibold text-white tabular-nums">
                      {activeColStat.unique_values} ({activeColStat.unique_pct}%)
                    </div>
                  </div>
                  <div className="bg-[#141313] border border-[#262626] rounded p-2">
                    <div className="text-[9px] uppercase text-[#8e9192]">
                      {activeColStat.type === 'numeric' ? 'Median' : 'Top Value'}
                    </div>
                    <div className="text-xs font-semibold text-white truncate tabular-nums">
                      {activeColStat.type === 'numeric'
                        ? activeColStat.median ?? '—'
                        : activeColStat.top ?? '—'}
                    </div>
                  </div>
                  <div className="bg-[#141313] border border-[#262626] rounded p-2">
                    <div className="text-[9px] uppercase text-[#8e9192]">
                      {activeColStat.type === 'numeric' ? 'Mean ± Std' : 'Top Share'}
                    </div>
                    <div className="text-xs font-semibold text-white truncate tabular-nums">
                      {activeColStat.type === 'numeric'
                        ? `${activeColStat.mean ?? '—'}`
                        : `${activeColStat.top_pct ?? 0}%`}
                    </div>
                  </div>
                </div>

                {/* Mini Distribution Bar Chart */}
                <div className="h-32 bg-[#0e0e0e] border border-[#262626] rounded p-2">
                  {activeColStat.type === 'numeric' &&
                  activeColStat.histogram &&
                  activeColStat.histogram.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={activeColStat.histogram} margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
                        <XAxis dataKey="range" hide />
                        <YAxis tick={{ fill: '#8e9192', fontSize: 9, fontFamily: 'JetBrains Mono' }} stroke="#262626" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#141313',
                            borderColor: '#262626',
                            color: '#e5e2e1',
                            fontFamily: 'JetBrains Mono',
                            fontSize: 10,
                          }}
                        />
                        <Bar dataKey="count" fill="#ffffff" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : activeColStat.top_values && activeColStat.top_values.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={activeColStat.top_values.slice(0, 5)}
                        layout="vertical"
                        margin={{ top: 2, right: 12, left: 4, bottom: 2 }}
                      >
                        <XAxis type="number" hide />
                        <YAxis
                          dataKey="value"
                          type="category"
                          width={75}
                          tick={{ fill: '#e5e2e1', fontSize: 9, fontFamily: 'JetBrains Mono' }}
                          stroke="#262626"
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#141313',
                            borderColor: '#262626',
                            color: '#e5e2e1',
                            fontFamily: 'JetBrains Mono',
                            fontSize: 10,
                          }}
                        />
                        <Bar dataKey="count" fill="#60a5fa" radius={[0, 2, 2, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center font-mono text-[11px] text-[#8e9192]">
                      Distribution unavailable
                    </div>
                  )}
                </div>

                {/* Bottom Range / Skew Footer */}
                <div className="flex items-center justify-between font-mono text-[10px] text-[#8e9192]">
                  {activeColStat.type === 'numeric' ? (
                    <>
                      <span>
                        Range: {activeColStat.min ?? '—'} → {activeColStat.max ?? '—'}
                      </span>
                      <span>
                        IQR Outliers: {activeColStat.outliers_iqr ?? 0}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>Non-null: {activeColStat.count.toLocaleString()}</span>
                      <span>Missing: {activeColStat.missing_pct}%</span>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center font-mono text-xs text-[#8e9192]">
                Select a column to inspect
              </div>
            )}
          </Panel>
        </div>

        {/* Compact Replace Dropzone */}
        <div className="lg:col-span-3">
          <div
            onDrop={onDrop}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onClick={() => !loading && fileRef.current?.click()}
            className={`h-[310px] rounded border border-dashed p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-white bg-[#201f1f]'
                : 'border-[#262626] bg-[#141313] hover:border-[#444748] hover:bg-[#1c1b1b]'
            }`}
          >
            {loading ? (
              <div className="flex flex-col items-center gap-3">
                <div className="w-7 h-7 border-2 border-[#353434] border-t-white rounded-full animate-spin" />
                <span className="font-mono text-xs text-white">Loading dataset...</span>
              </div>
            ) : (
              <>
                <UploadCloud size={28} className="text-[#8e9192] mb-2.5" strokeWidth={1.6} />
                <div className="text-sm font-semibold text-white mb-1">Replace Dataset</div>
                <p className="text-[11px] text-[#8e9192] leading-relaxed">
                  Drop a CSV, TSV, or XLSX file here or click to upload.
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/datasets');
                  }}
                  className="mt-4 font-mono text-[11px] text-[#c4c7c8] underline underline-offset-4 hover:text-white"
                >
                  Browse Store
                </button>
              </>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleFile(file);
              }}
            />
          </div>
        </div>
      </div>

      {/* Dataset Preview Table */}
      <Panel
        title="Dataset Preview"
        icon={<TableIcon size={14} />}
        noPadding
        actions={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8e9192]" />
              <input
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder="Search rows..."
                className="bg-[#0e0e0e] border border-[#262626] rounded pl-7 pr-2.5 py-1 font-mono text-[11px] text-white placeholder:text-[#8e9192] focus:outline-none focus:border-white w-36 sm:w-52"
              />
            </div>
            <Badge tone="muted">
              {filteredRows.length} rows
            </Badge>
          </div>
        }
      >
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#2a2a2a] border-b border-[#262626]">
              <tr>
                <th className="px-3 py-2.5 font-mono text-[11px] font-medium text-[#8e9192] w-12">
                  #
                </th>
                {(info?.column_names ?? []).map((col) => (
                  <th
                    key={col}
                    className="px-3 py-2.5 font-mono text-[11px] font-medium text-[#c4c7c8] whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262626] font-mono text-xs">
              {filteredRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-[#2a2a2a]/60 transition-colors">
                  <td className="px-3 py-2 text-[#8e9192] tabular-nums">{idx + 1}</td>
                  {(info?.column_names ?? []).map((col) => {
                    const val = row[col];
                    const isNull = val === null || val === undefined || val === '';
                    return (
                      <td key={col} className="px-3 py-2 whitespace-nowrap text-[#e5e2e1] tabular-nums">
                        {isNull ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 text-[10px]">
                            null
                          </span>
                        ) : (
                          String(val)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td
                    colSpan={(info?.column_names?.length ?? 0) + 1}
                    className="py-10 text-center font-mono text-xs text-[#8e9192]"
                  >
                    No preview rows match filter
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
