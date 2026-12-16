import { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  AlertTriangle,
  Play,
  Download,
  Database,
  ArrowRight,
  Search,
  CheckSquare,
  Square,
  Sliders,
  Info,
  AlertCircle,
  CheckCircle2,
  Hash,
  Tag,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { apiService } from '../api';
import type { SessionStatus, ProfileResponse, AnalysisResponse } from '../api';
import { Panel, StatTile, Badge, EmptyState } from '../components/UiPrimitives';
import { useToast } from '../components/toast';

interface AnalysisPageProps {
  status: SessionStatus | null;
}

type AnalysisTab = 'description' | 'models' | 'correlation' | 'boxplots';

const ALGO_ROUTE_MAP: Record<string, string> = {
  'Logistic Regression': 'logistic_regression',
  'Linear Regression': 'linear_regression',
  'Random Forest': 'random_forest',
  SVM: 'svm',
  SVR: 'svr',
};

export default function AnalysisPage({ status }: AnalysisPageProps) {
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [selectedColumn, setSelectedColumn] = useState<string>('');
  const [featureCols, setFeatureCols] = useState<string[]>([]);
  const [targetCol, setTargetCol] = useState('');
  const [colSearch, setColSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [activeTab, setActiveTab] = useState<AnalysisTab>('description');
  const navigate = useNavigate();
  const { addToast } = useToast();

  const hasData = Boolean(status?.has_data);
  const datasetName = status?.dataset_name;

  useEffect(() => {
    let cancelled = false;
    const loadProfile = async () => {
      if (!hasData) {
        setProfile(null);
        setAnalysis(null);
        setSelectedColumn('');
        return;
      }
      try {
        const p = await apiService.getProfile();
        if (cancelled) return;
        setProfile(p.data);
        const cols = p.data.column_names || [];
        if (cols.length > 0) {
          setSelectedColumn((prev) => (prev && cols.includes(prev) ? prev : cols[0]));
          setTargetCol((prev) => (prev && cols.includes(prev) ? prev : cols[cols.length - 1]));
          setFeatureCols((prev) => {
            const validPrev = prev.filter((c) => cols.includes(c));
            return validPrev.length > 0 ? validPrev : cols.slice(0, -1);
          });
        }
      } catch {
        // ignore if session cleared
      }
    };
    loadProfile();
    return () => {
      cancelled = true;
    };
  }, [hasData, datasetName]);

  const allCols = profile?.column_names ?? [];

  const toggleFeature = (col: string) => {
    setFeatureCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const selectAllFeatures = () => setFeatureCols(allCols.filter((c) => c !== targetCol));
  const selectNumericFeatures = () =>
    setFeatureCols(
      allCols.filter((c) => c !== targetCol && profile?.column_statistics?.[c]?.type === 'numeric')
    );
  const clearFeatures = () => setFeatureCols([]);

  const runAnalysis = async () => {
    if (!targetCol || featureCols.length === 0) {
      const msg = 'Select at least one feature column and a target column.';
      setError(msg);
      addToast(msg, 'warning');
      return;
    }
    if (featureCols.includes(targetCol)) {
      setError('Target column cannot also be included as a feature column.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiService.generateAnalysis({
        feature_columns: featureCols,
        target_column: targetCol,
      });
      setAnalysis(res.data);
      setActiveTab('models');
      addToast('Target analysis & 3-fold CV benchmark complete.', 'success');
    } catch (e: any) {
      const msg = e?.response?.data?.detail || 'Analysis failed';
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const totalMissing = profile?.missing_total ?? 0;

  const targetCorrData = useMemo(() => {
    if (!profile?.correlation_matrix || !targetCol) return [];
    const targetRow = profile.correlation_matrix[targetCol];
    if (!targetRow) return [];
    return Object.entries(targetRow)
      .filter(([col, val]) => col !== targetCol && val !== null && val !== undefined)
      .map(([col, val]) => ({
        feature: col,
        correlation: Number((val as number).toFixed(3)),
        absCorr: Math.abs(val as number),
      }))
      .sort((a, b) => b.absCorr - a.absCorr)
      .slice(0, 12);
  }, [profile, targetCol]);

  const benchmarkChartData = useMemo(() => {
    if (!analysis?.model_comparisons) return [];
    return analysis.model_comparisons.map((m) => ({
      model: m.model,
      metric1: parseFloat(m.metric1_value) || 0,
      metric2: parseFloat(m.metric2_value) || 0,
      metric1Name: m.metric1_name,
      metric2Name: m.metric2_name,
    }));
  }, [analysis]);

  const numericCorrCols = useMemo(() => {
    if (!profile?.correlation_matrix) return [];
    return Object.keys(profile.correlation_matrix).slice(0, 10);
  }, [profile]);

  if (!status?.has_data) {
    return (
      <EmptyState
        icon={<BarChart3 size={22} />}
        title="No Dataset Loaded"
        description="Upload a CSV dataset or load one from the Dataset Store to inspect full data descriptions, distributions, correlations, and model benchmarks."
        action={
          <div className="flex gap-2">
            <button
              onClick={() => navigate('/')}
              className="px-4 py-2 rounded bg-white text-[#141313] font-mono text-xs font-semibold hover:bg-[#e5e2e1] transition-colors"
            >
              Upload Dataset
            </button>
            <button
              onClick={() => navigate('/datasets')}
              className="px-4 py-2 rounded border border-[#262626] bg-[#141313] text-white font-mono text-xs hover:bg-[#2a2a2a] transition-colors flex items-center gap-1.5"
            >
              <Database size={13} />
              Dataset Store
            </button>
          </div>
        }
      />
    );
  }

  const filteredChecklist = allCols.filter((c) =>
    c.toLowerCase().includes(colSearch.toLowerCase())
  );

  const activeColStat = selectedColumn ? profile?.column_statistics?.[selectedColumn] : null;

  const inferredTask = (() => {
    const stat = profile?.column_statistics?.[targetCol];
    if (!stat) return 'auto';
    if (stat.type === 'categorical') return 'classification';
    return 'numeric / regression';
  })();

  const downloadDataUrl = (dataUrl: string, name: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = name;
    a.click();
  };

  return (
    <div className="fade-in flex flex-col gap-5">
      {/* Header */}
      <div className="border-b border-[#262626] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Data Description &amp; Analysis
          </h2>
          <p className="text-xs text-[#8e9192] mt-1 font-mono">
            Understand every column immediately via distributions, quartiles, skewness, quality checks, and target benchmarks
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {profile?.type_counts && (
            <Badge tone="muted">
              {profile.type_counts.numeric} NUM · {profile.type_counts.categorical} CAT
            </Badge>
          )}
          {status.dataset_name && <Badge tone="info">{status.dataset_name}</Badge>}
        </div>
      </div>

      {/* KPI Strip */}
      {profile && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatTile
            label="Rows"
            value={profile.rows.toLocaleString()}
            sub={`${profile.memory_usage_mb.toFixed(2)} MB`}
          />
          <StatTile
            label="Columns"
            value={profile.columns}
            sub={`${profile.type_counts?.numeric ?? 0} numeric · ${profile.type_counts?.categorical ?? 0} categorical`}
          />
          <StatTile
            label="Completeness"
            value={`${profile.completeness_pct ?? 100}%`}
            tone={totalMissing > 0 ? 'warning' : 'success'}
            sub={`${totalMissing.toLocaleString()} missing cells`}
          />
          <StatTile
            label="Duplicates"
            value={profile.duplicates.toLocaleString()}
            tone={profile.duplicates > 0 ? 'warning' : 'success'}
          />
        </div>
      )}

      {/* Main Diagnostics Tabs */}
      <Panel
        title="Dataset Explorer"
        icon={<BarChart3 size={14} />}
        actions={
          <div className="flex flex-wrap gap-1 bg-[#0e0e0e] border border-[#262626] rounded p-1">
            {(
              [
                { id: 'description', label: 'Data Description' },
                { id: 'models', label: 'Model Benchmark' },
                { id: 'correlation', label: 'Correlation' },
                { id: 'boxplots', label: 'Feature Plots' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1 rounded font-mono text-[11px] transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white text-[#141313] font-semibold'
                    : 'text-[#8e9192] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      >
        {/* TAB 1: COMPREHENSIVE DATA DESCRIPTION (INSTANT ON UPLOAD) */}
        {activeTab === 'description' && profile && (
          <div className="flex flex-col gap-6">
            {/* Insights + Strong Correlations */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-[#141313] border border-[#262626] rounded p-4">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-white uppercase tracking-wider mb-3">
                  <Info size={14} className="text-[#8e9192]" />
                  Automated Quality &amp; Schema Insights
                </div>
                <div className="flex flex-col gap-2">
                  {profile.insights.map((ins, i) => {
                    const Icon =
                      ins.level === 'alert'
                        ? AlertCircle
                        : ins.level === 'warning'
                        ? AlertTriangle
                        : CheckCircle2;
                    const cls =
                      ins.level === 'alert'
                        ? 'text-red-400 border-red-500/25 bg-red-500/5'
                        : ins.level === 'warning'
                        ? 'text-amber-400 border-amber-500/25 bg-amber-500/5'
                        : 'text-emerald-400 border-emerald-500/25 bg-emerald-500/5';
                    return (
                      <div key={i} className={`rounded border p-2.5 flex items-start gap-2.5 ${cls}`}>
                        <Icon size={14} className="shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-semibold text-white">
                            {ins.title}
                          </div>
                          <div className="font-mono text-[11px] text-[#c4c7c8] mt-0.5">
                            {ins.detail}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#141313] border border-[#262626] rounded p-4 flex flex-col">
                <div className="font-mono text-xs font-semibold text-white uppercase tracking-wider mb-3">
                  Notable Feature Correlations (|r| ≥ 0.5)
                </div>
                {profile.high_correlations && profile.high_correlations.length > 0 ? (
                  <div className="flex flex-col gap-2 overflow-y-auto max-h-56">
                    {profile.high_correlations.map((pair, i) => (
                      <div
                        key={i}
                        className="bg-[#0e0e0e] border border-[#262626] rounded px-3 py-2 flex items-center justify-between gap-2 font-mono text-xs"
                      >
                        <span className="text-[#e5e2e1] truncate">
                          {pair.col1} <span className="text-[#8e9192]">↔</span> {pair.col2}
                        </span>
                        <span
                          className={`font-semibold tabular-nums shrink-0 ${
                            pair.correlation >= 0 ? 'text-sky-400' : 'text-red-400'
                          }`}
                        >
                          {pair.correlation >= 0 ? '+' : ''}
                          {pair.correlation.toFixed(3)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center font-mono text-xs text-[#8e9192] py-8 text-center">
                    No strong linear correlations (|r| ≥ 0.5) detected across numeric columns.
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Column Distribution Explorer */}
            <div className="bg-[#141313] border border-[#262626] rounded p-4 flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#262626] pb-3">
                <div>
                  <div className="font-mono text-xs font-semibold text-white uppercase tracking-wider">
                    Column Distribution &amp; Detailed Profile
                  </div>
                  <p className="font-mono text-[11px] text-[#8e9192] mt-0.5">
                    Select any column pill or table row below to inspect its distribution, quartiles, and top values
                  </p>
                </div>
                <select
                  value={selectedColumn}
                  onChange={(e) => setSelectedColumn(e.target.value)}
                  className="bg-[#0e0e0e] border border-[#262626] rounded px-3 py-1.5 font-mono text-xs text-white focus:outline-none focus:border-white"
                >
                  {allCols.map((c) => (
                    <option key={c} value={c}>
                      {c} ({profile.data_types?.[c]})
                    </option>
                  ))}
                </select>
              </div>

              {activeColStat && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  {/* Chart */}
                  <div className="lg:col-span-6 bg-[#0e0e0e] border border-[#262626] rounded p-3">
                    <div className="flex items-center justify-between mb-2 font-mono text-[11px]">
                      <span className="text-white font-semibold flex items-center gap-1.5">
                        {activeColStat.type === 'numeric' ? (
                          <Hash size={13} className="text-[#8e9192]" />
                        ) : (
                          <Tag size={13} className="text-sky-400" />
                        )}
                        {selectedColumn}
                      </span>
                      <Badge tone={activeColStat.type === 'numeric' ? 'muted' : 'info'}>
                        {activeColStat.type === 'numeric'
                          ? 'Binned Histogram'
                          : 'Top Value Counts'}
                      </Badge>
                    </div>

                    <div className="h-52">
                      {activeColStat.type === 'numeric' &&
                      activeColStat.histogram &&
                      activeColStat.histogram.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={activeColStat.histogram}
                            margin={{ top: 8, right: 12, left: -10, bottom: 20 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                            <XAxis
                              dataKey="range"
                              tick={{ fill: '#8e9192', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                              stroke="#262626"
                              angle={-20}
                              textAnchor="end"
                            />
                            <YAxis
                              tick={{ fill: '#8e9192', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                              stroke="#262626"
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#141313',
                                borderColor: '#262626',
                                color: '#e5e2e1',
                                fontFamily: 'JetBrains Mono',
                                fontSize: 11,
                              }}
                            />
                            <Bar dataKey="count" fill="#ffffff" radius={[2, 2, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : activeColStat.top_values && activeColStat.top_values.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={activeColStat.top_values}
                            layout="vertical"
                            margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#262626" horizontal={false} />
                            <XAxis
                              type="number"
                              tick={{ fill: '#8e9192', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                              stroke="#262626"
                            />
                            <YAxis
                              dataKey="value"
                              type="category"
                              width={95}
                              tick={{ fill: '#e5e2e1', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                              stroke="#262626"
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#141313',
                                borderColor: '#262626',
                                color: '#e5e2e1',
                                fontFamily: 'JetBrains Mono',
                                fontSize: 11,
                              }}
                            />
                            <Bar dataKey="count" fill="#60a5fa" radius={[0, 2, 2, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center font-mono text-xs text-[#8e9192]">
                          No distribution data available
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Detailed Metrics Grid for Selected Column */}
                  <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono">
                    {activeColStat.type === 'numeric' ? (
                      <>
                        {[
                          { k: 'Non-Null', v: `${activeColStat.count.toLocaleString()}` },
                          { k: 'Missing', v: `${activeColStat.missing} (${activeColStat.missing_pct}%)` },
                          { k: 'Unique', v: `${activeColStat.unique_values} (${activeColStat.unique_pct}%)` },
                          { k: 'Min', v: activeColStat.min ?? '—' },
                          { k: '25% (Q1)', v: activeColStat.q25 ?? '—' },
                          { k: '50% (Median)', v: activeColStat.median ?? '—' },
                          { k: '75% (Q3)', v: activeColStat.q75 ?? '—' },
                          { k: 'Max', v: activeColStat.max ?? '—' },
                          { k: 'Mean', v: activeColStat.mean ?? '—' },
                          { k: 'Std Dev', v: activeColStat.std ?? '—' },
                          { k: 'Skewness', v: activeColStat.skew ?? '—' },
                          { k: 'IQR Outliers', v: `${activeColStat.outliers_iqr ?? 0}` },
                        ].map((item) => (
                          <div
                            key={item.k}
                            className="bg-[#0e0e0e] border border-[#262626] rounded px-3 py-2"
                          >
                            <div className="text-[10px] uppercase text-[#8e9192]">{item.k}</div>
                            <div className="text-xs font-semibold text-white mt-0.5 tabular-nums">
                              {String(item.v)}
                            </div>
                          </div>
                        ))}
                      </>
                    ) : (
                      <>
                        {[
                          { k: 'Non-Null', v: `${activeColStat.count.toLocaleString()}` },
                          { k: 'Missing', v: `${activeColStat.missing} (${activeColStat.missing_pct}%)` },
                          { k: 'Cardinality', v: `${activeColStat.unique_values} (${activeColStat.unique_pct}%)` },
                          { k: 'Mode (Top)', v: activeColStat.top ?? '—' },
                          { k: 'Mode Count', v: `${activeColStat.top_freq ?? 0}` },
                          { k: 'Mode Share', v: `${activeColStat.top_pct ?? 0}%` },
                        ].map((item) => (
                          <div
                            key={item.k}
                            className="bg-[#0e0e0e] border border-[#262626] rounded px-3 py-2"
                          >
                            <div className="text-[10px] uppercase text-[#8e9192]">{item.k}</div>
                            <div className="text-xs font-semibold text-white mt-0.5 truncate tabular-nums">
                              {String(item.v)}
                            </div>
                          </div>
                        ))}
                        {activeColStat.top_values && activeColStat.top_values.length > 0 && (
                          <div className="col-span-2 sm:col-span-3 bg-[#0e0e0e] border border-[#262626] rounded p-2.5">
                            <div className="text-[10px] uppercase text-[#8e9192] mb-1.5">
                              Top Category Breakdown
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {activeColStat.top_values.map((tv) => (
                                <span
                                  key={tv.value}
                                  className="px-2 py-0.5 rounded bg-[#201f1f] border border-[#262626] text-[11px] text-[#e5e2e1]"
                                >
                                  {tv.value}: <span className="text-sky-400">{tv.pct}%</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Full Descriptive Statistics Table (Click row to inspect) */}
            <div className="border border-[#262626] rounded overflow-hidden">
              <div className="px-3.5 py-2.5 bg-[#141313] border-b border-[#262626] font-mono text-[11px] uppercase tracking-wider text-[#c4c7c8] flex justify-between items-center">
                <span>Complete Data Description Table ({allCols.length} Columns)</span>
                <span className="text-[10px] text-[#8e9192]">Click any row to inspect distribution</span>
              </div>
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-left border-collapse font-mono text-xs">
                  <thead className="bg-[#2a2a2a] text-[#8e9192] sticky top-0">
                    <tr>
                      <th className="px-3 py-2">Column</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-right">Non-Null</th>
                      <th className="px-3 py-2 text-right">Missing</th>
                      <th className="px-3 py-2 text-right">Unique</th>
                      <th className="px-3 py-2 text-right">Min / Top</th>
                      <th className="px-3 py-2 text-right">Median / Share</th>
                      <th className="px-3 py-2 text-right">Mean</th>
                      <th className="px-3 py-2 text-right">Max</th>
                      <th className="px-3 py-2 text-right">Skew / Outliers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#262626]">
                    {allCols.map((col) => {
                      const st = profile.column_statistics?.[col];
                      const isNum = st?.type === 'numeric';
                      const isSel = selectedColumn === col;
                      return (
                        <tr
                          key={col}
                          onClick={() => setSelectedColumn(col)}
                          className={`cursor-pointer transition-colors ${
                            isSel ? 'bg-[#2a2a2a]' : 'hover:bg-[#2a2a2a]/50'
                          }`}
                        >
                          <td className="px-3 py-2 text-white font-semibold">{col}</td>
                          <td className="px-3 py-2 text-[#8e9192]">{profile.data_types?.[col]}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-[#c4c7c8]">
                            {st?.count?.toLocaleString() ?? '—'}
                          </td>
                          <td
                            className={`px-3 py-2 text-right tabular-nums ${
                              (st?.missing ?? 0) > 0 ? 'text-amber-400' : 'text-[#8e9192]'
                            }`}
                          >
                            {st ? `${st.missing} (${st.missing_pct}%)` : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[#c4c7c8]">
                            {st?.unique_values ?? '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[#c4c7c8] max-w-[120px] truncate">
                            {isNum ? (st?.min ?? '—') : (st?.top ?? '—')}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[#c4c7c8]">
                            {isNum ? (st?.median ?? '—') : `${st?.top_pct ?? 0}%`}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[#c4c7c8]">
                            {isNum ? (st?.mean ?? '—') : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[#c4c7c8]">
                            {isNum ? (st?.max ?? '—') : '—'}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-[#8e9192]">
                            {isNum
                              ? `${st?.skew ?? '—'} / ${st?.outliers_iqr ?? 0}`
                              : 'categorical'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MODEL BENCHMARK */}
        {activeTab === 'models' && (
          !analysis ? (
            <div className="py-12 text-center font-mono text-xs text-[#8e9192]">
              Select your target &amp; features below and click{' '}
              <span className="text-white">Run Target Analysis &amp; CV Benchmark</span> to compare baseline algorithms.
            </div>
          ) : analysis.model_comparisons.length === 0 ? (
            <div className="py-12 text-center font-mono text-xs text-[#8e9192]">
              Baseline comparison unavailable for the selected target/features.
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="bg-[#141313] border border-[#262626] rounded p-4">
                <div className="font-mono text-xs font-semibold text-white uppercase tracking-wider mb-3">
                  Cross-Validated Baseline Performance ({targetCol})
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={benchmarkChartData}
                      margin={{ top: 8, right: 20, left: 0, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                      <XAxis
                        dataKey="model"
                        tick={{ fill: '#e5e2e1', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                        stroke="#262626"
                      />
                      <YAxis
                        tick={{ fill: '#8e9192', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                        stroke="#262626"
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#141313',
                          borderColor: '#262626',
                          color: '#e5e2e1',
                          fontFamily: 'JetBrains Mono',
                          fontSize: 11,
                        }}
                      />
                      <Bar
                        dataKey="metric1"
                        name={benchmarkChartData[0]?.metric1Name ?? 'Metric 1'}
                        fill="#ffffff"
                        radius={[2, 2, 0, 0]}
                      />
                      <Bar
                        dataKey="metric2"
                        name={benchmarkChartData[0]?.metric2Name ?? 'Metric 2'}
                        fill="#60a5fa"
                        radius={[2, 2, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {analysis.model_comparisons.map((m, i) => {
                  const algoSlug = ALGO_ROUTE_MAP[m.model] || 'random_forest';
                  return (
                    <div
                      key={i}
                      className="bg-[#141313] border border-[#262626] rounded px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#2a2a2a] text-[#c4c7c8]">
                          #{i + 1}
                        </span>
                        <span className="font-mono text-sm font-semibold text-white">
                          {m.model}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-6">
                        <div>
                          <div className="font-mono text-[10px] uppercase text-[#8e9192]">
                            {m.metric1_name}
                          </div>
                          <div className="font-mono text-sm font-bold text-white tabular-nums">
                            {m.metric1_value}
                          </div>
                        </div>
                        <div>
                          <div className="font-mono text-[10px] uppercase text-[#8e9192]">
                            {m.metric2_name}
                          </div>
                          <div className="font-mono text-sm font-bold text-sky-400 tabular-nums">
                            {m.metric2_value}
                          </div>
                        </div>
                        <button
                          onClick={() => navigate(`/train?algo=${algoSlug}`)}
                          className="px-3 py-1.5 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-[11px] font-semibold flex items-center gap-1 transition-colors"
                        >
                          Configure &amp; Train
                          <ArrowRight size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )
        )}

        {/* TAB 3: CORRELATION */}
        {activeTab === 'correlation' && (
          <div className="flex flex-col gap-5">
            {targetCorrData.length > 0 && (
              <div className="bg-[#141313] border border-[#262626] rounded p-4">
                <div className="font-mono text-xs font-semibold text-white uppercase tracking-wider mb-1">
                  Feature Correlation vs Target ({targetCol})
                </div>
                <p className="font-mono text-[11px] text-[#8e9192] mb-3">
                  Pearson r coefficient across numeric features
                </p>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={targetCorrData}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#262626" horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[-1, 1]}
                        tick={{ fill: '#8e9192', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                        stroke="#262626"
                      />
                      <YAxis
                        dataKey="feature"
                        type="category"
                        width={110}
                        tick={{ fill: '#e5e2e1', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                        stroke="#262626"
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#141313',
                          borderColor: '#262626',
                          color: '#e5e2e1',
                          fontFamily: 'JetBrains Mono',
                          fontSize: 11,
                        }}
                      />
                      <Bar dataKey="correlation" radius={[0, 2, 2, 0]}>
                        {targetCorrData.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={entry.correlation >= 0 ? '#60a5fa' : '#f87171'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {numericCorrCols.length >= 2 && profile?.correlation_matrix && (
              <div className="bg-[#141313] border border-[#262626] rounded p-4 overflow-x-auto">
                <div className="font-mono text-xs font-semibold text-white uppercase tracking-wider mb-3">
                  Interactive Correlation Grid (Top {numericCorrCols.length} Numeric Columns)
                </div>
                <table className="border-collapse font-mono text-[11px]">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-[#8e9192]" />
                      {numericCorrCols.map((c) => (
                        <th key={c} className="p-2 text-[#c4c7c8] font-normal max-w-[90px] truncate" title={c}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {numericCorrCols.map((rowCol) => (
                      <tr key={rowCol}>
                        <td className="p-2 text-[#c4c7c8] pr-3 whitespace-nowrap">{rowCol}</td>
                        {numericCorrCols.map((colCol) => {
                          const val = profile.correlation_matrix[rowCol]?.[colCol];
                          const num = typeof val === 'number' ? val : 0;
                          const alpha = Math.min(0.85, Math.abs(num) * 0.75 + 0.08);
                          const bg =
                            num >= 0
                              ? `rgba(96, 165, 250, ${alpha})`
                              : `rgba(248, 113, 113, ${alpha})`;
                          return (
                            <td
                              key={colCol}
                              title={`${rowCol} × ${colCol}: ${num.toFixed(3)}`}
                              className="p-2 text-center border border-[#0e0e0e] tabular-nums text-white min-w-[54px]"
                              style={{ backgroundColor: bg }}
                            >
                              {val !== null && val !== undefined ? num.toFixed(2) : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {analysis?.correlation_matrix && (
              <div className="bg-[#141313] border border-[#262626] rounded p-4">
                <div className="flex justify-between items-center mb-3">
                  <span className="font-mono text-xs text-[#c4c7c8]">Rendered Heatmap PNG</span>
                  <button
                    onClick={() =>
                      downloadDataUrl(analysis.correlation_matrix!, 'correlation_matrix.png')
                    }
                    className="px-2.5 py-1 rounded border border-[#262626] bg-[#201f1f] hover:bg-[#2a2a2a] font-mono text-[11px] text-white flex items-center gap-1.5"
                  >
                    <Download size={12} /> Download PNG
                  </button>
                </div>
                <img
                  src={analysis.correlation_matrix}
                  alt="Correlation Matrix"
                  className="w-full rounded border border-[#262626]"
                />
              </div>
            )}
          </div>
        )}

        {/* TAB 4: BOXPLOTS */}
        {activeTab === 'boxplots' && (
          analysis?.boxplots ? (
            <div className="bg-[#141313] border border-[#262626] rounded p-4">
              <div className="flex justify-between items-center mb-3">
                <span className="font-mono text-xs text-[#c4c7c8]">Feature vs Target Distributions</span>
                <button
                  onClick={() => downloadDataUrl(analysis.boxplots!, 'feature_plots.png')}
                  className="px-2.5 py-1 rounded border border-[#262626] bg-[#201f1f] hover:bg-[#2a2a2a] font-mono text-[11px] text-white flex items-center gap-1.5"
                >
                  <Download size={12} /> Download PNG
                </button>
              </div>
              <img
                src={analysis.boxplots}
                alt="Feature Distribution Plots"
                className="w-full rounded border border-[#262626]"
              />
            </div>
          ) : (
            <div className="py-12 text-center font-mono text-xs text-[#8e9192]">
              {analysis
                ? 'No numeric feature columns available for distribution plots.'
                : 'Select target & features below and click "Run Target Analysis & CV Benchmark" to generate feature plots.'}
            </div>
          )
        )}
      </Panel>

      {/* Target-Specific Analysis & CV Benchmark Runner */}
      <Panel
        title="Target-Specific Analysis & Model Benchmark"
        subtitle="Select features and target to compute feature-vs-target plots and 3-fold CV scores"
        icon={<Sliders size={14} />}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Feature Selector */}
          <div className="lg:col-span-7 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#c4c7c8]">
                Feature Columns ({featureCols.length} / {Math.max(0, allCols.length - 1)})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAllFeatures}
                  className="px-2 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[10px] text-[#c4c7c8] hover:text-white"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={selectNumericFeatures}
                  className="px-2 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[10px] text-[#c4c7c8] hover:text-white"
                >
                  Numeric
                </button>
                <button
                  type="button"
                  onClick={clearFeatures}
                  className="px-2 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[10px] text-[#c4c7c8] hover:text-white"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8e9192]" />
              <input
                value={colSearch}
                onChange={(e) => setColSearch(e.target.value)}
                placeholder="Filter columns..."
                className="w-full bg-[#0e0e0e] border border-[#262626] rounded pl-8 pr-3 py-1.5 font-mono text-xs text-white placeholder:text-[#8e9192] focus:outline-none focus:border-white"
              />
            </div>

            <div className="bg-[#0e0e0e] border border-[#262626] rounded max-h-44 overflow-y-auto p-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1">
              {filteredChecklist.map((col) => {
                const isTarget = col === targetCol;
                const selected = featureCols.includes(col);
                const dtype = profile?.data_types?.[col] ?? '';
                return (
                  <button
                    key={col}
                    type="button"
                    disabled={isTarget}
                    onClick={() => toggleFeature(col)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-left font-mono text-xs transition-colors ${
                      isTarget
                        ? 'opacity-35 cursor-not-allowed text-[#8e9192]'
                        : selected
                        ? 'bg-[#2a2a2a] text-white border border-[#444748]'
                        : 'text-[#8e9192] hover:bg-[#1c1b1b] hover:text-[#e5e2e1] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {selected ? (
                        <CheckSquare size={13} className="text-white shrink-0" />
                      ) : (
                        <Square size={13} className="text-[#444748] shrink-0" />
                      )}
                      <span className="truncate">{col}</span>
                    </span>
                    <span className="text-[10px] text-[#8e9192] shrink-0">
                      {isTarget ? 'TARGET' : dtype}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target & Execute */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-3">
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[#c4c7c8] mb-1.5">
                  Target Column
                </label>
                <select
                  value={targetCol}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTargetCol(v);
                    setFeatureCols((prev) => prev.filter((c) => c !== v));
                  }}
                  className="w-full bg-[#0e0e0e] border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-white"
                >
                  {allCols.map((col) => (
                    <option key={col} value={col}>
                      {col} ({profile?.data_types?.[col] ?? '?'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-[#0e0e0e] border border-[#262626] rounded p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#8e9192]">TARGET PROFILE</span>
                  <Badge tone="info">{inferredTask}</Badge>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#8e9192]">TARGET MISSING</span>
                  <span className="text-white">
                    {profile?.missing_values?.[targetCol] ?? 0} rows
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#8e9192]">BENCHMARK</span>
                  <span className="text-white">3x Cross-Validation</span>
                </div>
              </div>
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500/30 rounded px-3 py-2 text-xs font-mono text-red-300 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                {error}
              </div>
            )}

            <button
              onClick={runAnalysis}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-[#141313]/30 border-t-[#141313] rounded-full animate-spin" />
                  Running Benchmark &amp; Plots...
                </>
              ) : (
                <>
                  <Play size={13} fill="currentColor" />
                  Run Target Analysis &amp; CV Benchmark
                </>
              )}
            </button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
