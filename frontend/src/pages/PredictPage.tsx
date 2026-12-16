import { useState, useEffect, useRef } from 'react';
import {
  Zap,
  AlertTriangle,
  Upload,
  Sparkles,
  Package,
  RotateCcw,
  CheckCircle2,
  Sliders,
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
} from 'recharts';
import { apiService } from '../api';
import type {
  SessionStatus,
  PredictionResponse,
  SavedModelInfo,
  ProfileResponse,
} from '../api';
import { Panel, Badge, EmptyState } from '../components/UiPrimitives';
import { useToast } from '../components/toast';

interface PredictPageProps {
  status: SessionStatus | null;
  onModelChange: () => Promise<void> | void;
}

interface PredictionHistoryItem {
  id: number;
  inputs: Record<string, unknown>;
  prediction: string | number;
  confidence: number | null;
}

export default function PredictPage({ status, onModelChange }: PredictPageProps) {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const uploadRef = useRef<HTMLInputElement>(null);

  const [savedModels, setSavedModels] = useState<SavedModelInfo[]>([]);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [featureCols, setFeatureCols] = useState<string[]>([]);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [modelActionLoading, setModelActionLoading] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [history, setHistory] = useState<PredictionHistoryItem[]>([]);

  const loadModelsRegistry = async () => {
    try {
      const res = await apiService.listSavedModels();
      setSavedModels(res.data.models);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadModelsRegistry();
  }, [status?.has_model, status?.model_name]);

  const hasModel = Boolean(status?.has_model);
  const hasData = Boolean(status?.has_data);
  const modelName = status?.model_name;
  const targetCol = status?.target_col;
  const origColsKey = (status?.original_feature_cols ?? []).join('\u0001');
  const featColsKey = (status?.feature_cols ?? []).join('\u0001');

  useEffect(() => {
    let cancelled = false;
    const syncContext = async () => {
      const origCols = origColsKey ? origColsKey.split('\u0001') : [];
      const featCols = featColsKey ? featColsKey.split('\u0001') : [];
      const cols = origCols.length > 0 ? origCols : featCols;

      if (cols.length > 0) {
        setFeatureCols(cols);
      } else if (hasData) {
        try {
          const p = await apiService.getProfile();
          if (cancelled) return;
          setProfile(p.data);
          const allCols = p.data.column_names || [];
          setFeatureCols(allCols.filter((c) => c !== targetCol));
        } catch {
          // ignore
        }
      } else {
        setFeatureCols([]);
      }

      if (hasData) {
        try {
          const p = await apiService.getProfile();
          if (!cancelled) setProfile(p.data);
        } catch {
          // ignore
        }
      }
    };
    syncContext();
    return () => {
      cancelled = true;
    };
  }, [hasModel, hasData, modelName, targetCol, origColsKey, featColsKey]);

  const handleLoadSavedModel = async (filename: string) => {
    setModelActionLoading(filename);
    setError('');
    setResult(null);
    try {
      const res = await apiService.loadSavedModel(filename);
      setFeatureCols(res.data.feature_columns || []);
      setInputs({});
      await onModelChange();
      addToast(`Loaded model ${filename}`, 'success');
    } catch (e: any) {
      const msg = e?.response?.data?.detail || `Failed to load ${filename}`;
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setModelActionLoading(null);
    }
  };

  const handleUploadPkl = async (file: File) => {
    setModelActionLoading('upload');
    setError('');
    setResult(null);
    try {
      const res = await apiService.uploadModel(file);
      setFeatureCols(res.data.feature_columns || []);
      setInputs({});
      await onModelChange();
      await loadModelsRegistry();
      addToast(`Uploaded ${res.data.model_name}`, 'success');
    } catch (e: any) {
      const msg = e?.response?.data?.detail || 'Failed to upload .pkl model';
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setModelActionLoading(null);
    }
  };

  const handleFillSample = async () => {
    try {
      const res = await apiService.getSampleRow();
      if (!res.data.row) {
        addToast('No active dataset sample row available.', 'warning');
        return;
      }
      const next: Record<string, string> = {};
      Object.entries(res.data.row).forEach(([k, v]) => {
        next[k] = v === null || v === undefined ? '' : String(v);
      });
      setInputs(next);
      addToast('Populated inputs from dataset row.', 'info');
    } catch {
      addToast('Failed to fetch sample row.', 'error');
    }
  };

  const handlePredict = async () => {
    setError('');
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {};
      featureCols.forEach((col) => {
        const raw = (inputs[col] ?? '').trim();
        if (raw === '') {
          payload[col] = 0;
        } else {
          const num = Number(raw);
          payload[col] = Number.isNaN(num) ? raw : num;
        }
      });

      const res = await apiService.predict(payload);
      setResult(res.data);
      setHistory((prev) => [
        {
          id: prev.length + 1,
          inputs: payload,
          prediction: res.data.prediction,
          confidence: res.data.confidence,
        },
        ...prev.slice(0, 9),
      ]);
    } catch (e: any) {
      const msg = e?.response?.data?.detail || 'Prediction failed';
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const probData = result?.probabilities
    ? Object.entries(result.probabilities)
        .map(([label, prob]) => ({
          label,
          probability: Number((prob * 100).toFixed(2)),
        }))
        .sort((a, b) => b.probability - a.probability)
    : [];

  return (
    <div className="fade-in flex flex-col gap-5">
      {/* Header */}
      <div className="border-b border-[#262626] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Inference &amp; Model Registry
          </h2>
          <p className="text-xs text-[#8e9192] mt-1 font-mono">
            Run real-time predictions using your trained session model or load a saved .pkl artifact
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => uploadRef.current?.click()}
            disabled={modelActionLoading === 'upload'}
            className="px-3.5 py-2 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-xs text-white flex items-center gap-1.5 transition-colors"
          >
            <Upload size={13} />
            {modelActionLoading === 'upload' ? 'Loading...' : 'Upload .pkl'}
          </button>
          <input
            ref={uploadRef}
            type="file"
            accept=".pkl"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleUploadPkl(e.target.files[0])}
          />
        </div>
      </div>

      {/* Saved Models Registry Strip */}
      {savedModels.length > 0 && (
        <Panel
          title="Saved Model Artifacts"
          subtitle="Click any exported .pkl model in backend/models/ to load it into active memory"
          icon={<Package size={14} />}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {savedModels.map((m) => {
              const isActive = status?.has_model && status.model_name === m.filename;
              const busy = modelActionLoading === m.filename;
              return (
                <div
                  key={m.filename}
                  className={`p-3 rounded border flex items-center justify-between gap-3 transition-colors ${
                    isActive
                      ? 'bg-[#2a2a2a] border-white/40'
                      : 'bg-[#141313] border-[#262626] hover:border-[#444748]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-white truncate">
                        {m.filename}
                      </span>
                      {isActive && <Badge tone="success">ACTIVE</Badge>}
                    </div>
                    <div className="font-mono text-[10px] text-[#8e9192] mt-1">
                      {m.model_type || 'model'} · {m.task_type || 'unknown'} · {m.size_kb} KB
                    </div>
                  </div>
                  <button
                    onClick={() => handleLoadSavedModel(m.filename)}
                    disabled={Boolean(modelActionLoading)}
                    className="px-2.5 py-1.5 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-[11px] font-semibold shrink-0 disabled:opacity-50"
                  >
                    {busy ? 'Loading' : 'Load'}
                  </button>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {/* No Model Empty State */}
      {!status?.has_model ? (
        <EmptyState
          icon={<Zap size={22} />}
          title="No Active Model in Memory"
          description="Train a new model in the Train Pipeline, load one of the saved .pkl artifacts above, or upload a .pkl model file."
          action={
            <button
              onClick={() => navigate('/train')}
              className="px-4 py-2 rounded bg-white text-[#141313] font-mono text-xs font-semibold hover:bg-[#e5e2e1] transition-colors flex items-center gap-1.5"
            >
              <Sliders size={13} />
              Go to Train Pipeline
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Input Form */}
          <div className="lg:col-span-7">
            <Panel
              title="Feature Vector Input"
              icon={<Zap size={14} />}
              actions={
                <div className="flex items-center gap-2">
                  <Badge tone="primary">{status.model_type}</Badge>
                  {status.task_type && <Badge tone="info">{status.task_type}</Badge>}
                </div>
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[#262626]">
                <div className="font-mono text-[11px] text-[#8e9192]">
                  Target:{' '}
                  <span className="text-white">
                    {status.target_col || 'target'}
                  </span>{' '}
                  · {featureCols.length} inputs
                </div>
                <div className="flex items-center gap-2">
                  {status.has_data && (
                    <button
                      type="button"
                      onClick={handleFillSample}
                      className="px-2.5 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[11px] text-[#c4c7c8] hover:text-white flex items-center gap-1.5"
                    >
                      <Sparkles size={12} />
                      Fill Sample Row
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInputs({})}
                    className="px-2.5 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[11px] text-[#8e9192] hover:text-white flex items-center gap-1"
                  >
                    <RotateCcw size={11} />
                    Clear
                  </button>
                </div>
              </div>

              {featureCols.length === 0 ? (
                <div className="bg-amber-500/10 border border-amber-500/25 rounded px-3.5 py-3 font-mono text-xs text-amber-300 flex items-center gap-2">
                  <AlertTriangle size={15} className="shrink-0" />
                  Feature column schema unavailable for this model artifact. Train a model or attach metadata JSON.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {featureCols.map((col) => {
                    const dtype = profile?.data_types?.[col];
                    return (
                      <div key={col} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <label className="text-[#c4c7c8] truncate">{col}</label>
                          {dtype && <span className="text-[10px] text-[#8e9192]">{dtype}</span>}
                        </div>
                        <input
                          value={inputs[col] ?? ''}
                          onChange={(e) =>
                            setInputs((prev) => ({ ...prev, [col]: e.target.value }))
                          }
                          onKeyDown={(e) => e.key === 'Enter' && handlePredict()}
                          placeholder="0"
                          className="w-full bg-[#0e0e0e] border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white placeholder:text-[#444748] focus:outline-none focus:border-white"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {error && (
                <div className="mt-4 bg-red-500/10 border border-red-500/30 rounded px-3 py-2.5 text-xs font-mono text-red-300 flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  {error}
                </div>
              )}

              <button
                onClick={handlePredict}
                disabled={loading || featureCols.length === 0}
                className="w-full mt-5 py-2.5 px-4 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-[#141313]/30 border-t-[#141313] rounded-full animate-spin" />
                    Running Inference...
                  </>
                ) : (
                  <>
                    <Zap size={13} />
                    Run Prediction
                  </>
                )}
              </button>
            </Panel>
          </div>

          {/* Prediction Result & Probabilities */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {result ? (
              <Panel
                title="Inference Output"
                icon={<CheckCircle2 size={14} className="text-emerald-400" />}
              >
                <div className="bg-[#0e0e0e] border border-[#262626] rounded p-6 text-center flex flex-col items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-[#8e9192]">
                    Predicted {status.target_col || 'Outcome'}
                  </span>
                  <div className="font-mono text-4xl font-bold text-white tracking-tight break-all">
                    {typeof result.prediction === 'number' && !Number.isInteger(result.prediction)
                      ? result.prediction.toFixed(4)
                      : String(result.prediction)}
                  </div>

                  {result.confidence !== null && result.confidence !== undefined && (
                    <div className="w-full max-w-xs mt-3">
                      <div className="flex justify-between font-mono text-[11px] mb-1">
                        <span className="text-[#8e9192]">Confidence</span>
                        <span className="text-emerald-400 font-semibold tabular-nums">
                          {(result.confidence * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#262626] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-300"
                          style={{ width: `${(result.confidence * 100).toFixed(1)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {probData.length > 0 && (
                  <div className="mt-4">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-[#8e9192] mb-2">
                      Class Probability Distribution (%)
                    </div>
                    <div className="h-44 bg-[#0e0e0e] border border-[#262626] rounded p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={probData}
                          layout="vertical"
                          margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#262626" horizontal={false} />
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            tick={{ fill: '#8e9192', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                            stroke="#262626"
                          />
                          <YAxis
                            dataKey="label"
                            type="category"
                            width={80}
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
                          <Bar dataKey="probability" fill="#ffffff" radius={[0, 2, 2, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </Panel>
            ) : (
              <div className="bg-[#201f1f] border border-[#262626] rounded p-10 text-center flex flex-col items-center justify-center">
                <div className="w-10 h-10 rounded border border-[#262626] bg-[#141313] flex items-center justify-center text-[#8e9192] mb-3">
                  <Zap size={18} />
                </div>
                <div className="text-sm font-semibold text-white mb-1">Awaiting Input Vector</div>
                <p className="font-mono text-[11px] text-[#8e9192]">
                  Provide feature values or click "Fill Sample Row" and execute inference.
                </p>
              </div>
            )}

            {/* Recent Inference Log */}
            {history.length > 0 && (
              <Panel title="Recent Predictions" noPadding>
                <div className="divide-y divide-[#262626] max-h-56 overflow-y-auto font-mono text-xs">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3"
                    >
                      <span className="text-[#8e9192] truncate">
                        #{item.id} ·{' '}
                        {Object.entries(item.inputs)
                          .slice(0, 3)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(', ')}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-white font-semibold">{String(item.prediction)}</span>
                        {item.confidence !== null && (
                          <span className="text-[10px] text-emerald-400">
                            {(item.confidence * 100).toFixed(0)}%
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
