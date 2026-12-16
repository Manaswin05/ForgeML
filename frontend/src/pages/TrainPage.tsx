import { useState, useEffect, useMemo } from 'react';
import {
  Sliders,
  Cpu,
  Download,
  AlertTriangle,
  CheckCircle2,
  Search,
  Database,
  Play,
  Zap,
  History,
  Sparkles,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiService } from '../api';
import type {
  SessionStatus,
  ProfileResponse,
  TrainingResponse,
  AlgorithmSpec,
  ExperimentRecord,
  CleaningOperations,
} from '../api';
import { Panel, Badge, EmptyState } from '../components/UiPrimitives';
import { useToast } from '../components/toast';

interface TrainPageProps {
  status: SessionStatus | null;
  onTrain: () => Promise<void> | void;
}

type MissingStrategy = 'none' | 'drop' | 'mean' | 'median';
type ScalingStrategy = 'none' | 'standard' | 'normalize';

export default function TrainPage({ status, onTrain }: TrainPageProps) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [algorithms, setAlgorithms] = useState<{
    classification: AlgorithmSpec[];
    regression: AlgorithmSpec[];
  } | null>(null);
  const [experiments, setExperiments] = useState<ExperimentRecord[]>([]);

  const [featureCols, setFeatureCols] = useState<string[]>([]);
  const [featureSearch, setFeatureSearch] = useState('');
  const [targetCol, setTargetCol] = useState('');
  const [taskType, setTaskType] = useState<'auto' | 'classification' | 'regression'>('auto');
  const [modelType, setModelType] = useState(searchParams.get('algo') || 'random_forest');
  const [modelName, setModelName] = useState('');
  const [testSize, setTestSize] = useState(0.2);

  // Preprocessing pipeline state matching backend DataCleaner keys
  const [missingStrategy, setMissingStrategy] = useState<MissingStrategy>('median');
  const [scalingStrategy, setScalingStrategy] = useState<ScalingStrategy>('standard');
  const [dropDuplicates, setDropDuplicates] = useState(true);
  const [fillCategoricalMode, setFillCategoricalMode] = useState(true);
  const [oneHotEncode, setOneHotEncode] = useState(true);

  const [hyperparams, setHyperparams] = useState<Record<string, number | string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TrainingResponse | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportedFile, setExportedFile] = useState('');

  useEffect(() => {
    apiService
      .getAlgorithms()
      .then((res) => setAlgorithms(res.data.algorithms))
      .catch(() => {});
  }, []);

  const refreshExperiments = async () => {
    try {
      const res = await apiService.getExperiments();
      setExperiments(res.data.experiments);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadSession = async () => {
      if (!status?.has_data) {
        setProfile(null);
        setResult(null);
        setExperiments([]);
        return;
      }
      try {
        const [p, exp] = await Promise.all([
          apiService.getProfile(),
          apiService.getExperiments(),
        ]);
        if (cancelled) return;
        setProfile(p.data);
        setExperiments(exp.data.experiments);
        const cols = p.data.column_names || [];
        if (cols.length > 0) {
          setTargetCol((prev) => (prev && cols.includes(prev) ? prev : cols[cols.length - 1]));
          setFeatureCols((prev) => {
            const valid = prev.filter((c) => cols.includes(c));
            return valid.length > 0 ? valid : cols.slice(0, -1);
          });
        }
      } catch {
        // ignore
      }
    };
    loadSession();
    return () => {
      cancelled = true;
    };
  }, [status?.has_data, status?.dataset_name]);

  const allCols = profile?.column_names ?? [];

  // Infer effective task type from target column
  const effectiveTask = useMemo<'classification' | 'regression'>(() => {
    if (taskType !== 'auto') return taskType;
    const stat = profile?.column_statistics?.[targetCol];
    if (!stat) return 'classification';
    if (stat.type === 'categorical') return 'classification';
    // Check if small discrete integer set via descriptive_stats or unique heuristic
    const dtype = profile?.data_types?.[targetCol] ?? '';
    if (dtype === 'bool' || dtype === 'object' || dtype === 'category') return 'classification';
    if (
      stat.min !== null &&
      stat.min !== undefined &&
      stat.max !== null &&
      stat.max !== undefined &&
      Number.isInteger(stat.min) &&
      Number.isInteger(stat.max) &&
      stat.max - stat.min <= 8
    ) {
      return 'classification';
    }
    return 'regression';
  }, [taskType, profile, targetCol]);

  const availableAlgos = useMemo(() => {
    if (!algorithms) return [];
    return algorithms[effectiveTask] ?? [];
  }, [algorithms, effectiveTask]);

  // Keep selected modelType valid when task switches
  useEffect(() => {
    if (availableAlgos.length === 0) return;
    if (!availableAlgos.some((a) => a.id === modelType)) {
      setModelType(availableAlgos[0].id);
    }
  }, [availableAlgos, modelType]);

  const activeAlgoSpec = useMemo(
    () => availableAlgos.find((a) => a.id === modelType) ?? null,
    [availableAlgos, modelType]
  );

  // Initialize defaults when algorithm switches
  useEffect(() => {
    if (!activeAlgoSpec) return;
    const defaults: Record<string, number | string> = {};
    activeAlgoSpec.hyperparameters.forEach((hp) => {
      defaults[hp.name] = hp.default;
    });
    setHyperparams(defaults);
  }, [activeAlgoSpec]);

  const toggleFeature = (col: string) => {
    setFeatureCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  // Detect potential preprocessing pitfalls
  const hasCategoricalSelected = useMemo(
    () =>
      featureCols.some(
        (c) => profile?.column_statistics?.[c]?.type === 'categorical'
      ),
    [featureCols, profile]
  );

  const hasMissingInSelected = useMemo(
    () =>
      [...featureCols, targetCol].some(
        (c) => (profile?.missing_values?.[c] ?? 0) > 0
      ),
    [featureCols, targetCol, profile]
  );

  const handleTrain = async () => {
    if (featureCols.length === 0) {
      setError('Select at least one feature column.');
      return;
    }
    if (!targetCol) {
      setError('Select a target column.');
      return;
    }
    setError('');
    setExportedFile('');
    setLoading(true);

    const cleaningOps: CleaningOperations = {
      drop_duplicates: dropDuplicates,
      drop_missing_values: missingStrategy === 'drop',
      fill_numeric_mean: missingStrategy === 'mean',
      fill_numeric_median: missingStrategy === 'median',
      fill_categorical_mode: fillCategoricalMode,
      one_hot_encode: oneHotEncode,
      standard_scale: scalingStrategy === 'standard',
      normalize: scalingStrategy === 'normalize',
    };

    try {
      const res = await apiService.trainModel({
        feature_columns: featureCols,
        target_column: targetCol,
        model_type: modelType,
        model_name: modelName.trim() || undefined,
        task_type: taskType,
        test_size: testSize,
        cleaning_operations: cleaningOps,
        hyperparameters: hyperparams,
      });
      setResult(res.data);
      await Promise.all([onTrain(), refreshExperiments()]);
      addToast(
        `Training complete (${res.data.model_type} · ${res.data.training_time_ms ?? 0} ms)`,
        'success'
      );
    } catch (e: any) {
      const msg = e?.response?.data?.detail || 'Training failed';
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    setExportLoading(true);
    try {
      const res = await apiService.exportModel();
      setExportedFile(res.data.filename);
      window.open(apiService.downloadModel(res.data.filename), '_blank');
      addToast(`Exported ${res.data.filename}`, 'success');
    } catch (e: any) {
      const msg = e?.response?.data?.detail || 'Export failed';
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setExportLoading(false);
    }
  };

  if (!status?.has_data) {
    return (
      <EmptyState
        icon={<Cpu size={22} />}
        title="No Dataset Loaded"
        description="Load a tabular dataset before configuring preprocessing steps and training a machine learning model."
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

  const filteredFeatureList = allCols.filter((c) =>
    c.toLowerCase().includes(featureSearch.toLowerCase())
  );

  const scalarMetricEntries = result
    ? Object.entries(result.metrics).filter(([, val]) => typeof val === 'number')
    : [];
  const confusionMatrix = result?.metrics?.confusion_matrix;

  const estTotalRows = profile?.rows ?? 0;
  const estTestRows = Math.round(estTotalRows * testSize);
  const estTrainRows = Math.max(0, estTotalRows - estTestRows);

  return (
    <div className="fade-in flex flex-col gap-5">
      {/* Page Header */}
      <div className="border-b border-[#262626] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Model Configuration
          </h2>
          <p className="text-xs text-[#8e9192] mt-1 font-mono">
            Configure target, features, preprocessing pipeline, and algorithm hyperparameters
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs text-[#c4c7c8]">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          Dataset: <span className="text-white">{status.dataset_name || 'Active'}</span>
        </div>
      </div>

      {/* Main Bento Grid matching stitch_screens/train_model.html */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (Steps 1 & 2) */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          {/* Target Selection */}
          <Panel
            title="Target Selection"
            subtitle="Dependent variable to predict"
            icon={<Sliders size={14} />}
          >
            <div className="flex flex-col gap-3">
              <div>
                <label className="block font-mono text-[11px] text-[#8e9192] mb-1">
                  Target Column
                </label>
                <select
                  value={targetCol}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTargetCol(next);
                    setFeatureCols((prev) => prev.filter((c) => c !== next));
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

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono text-[11px] text-[#8e9192]">Task Mode</span>
                  <Badge tone="info">
                    {taskType === 'auto' ? `Auto → ${effectiveTask}` : effectiveTask}
                  </Badge>
                </div>
                <div className="grid grid-cols-3 gap-1 bg-[#0e0e0e] border border-[#262626] rounded p-1">
                  {(['auto', 'classification', 'regression'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTaskType(mode)}
                      className={`py-1.5 rounded font-mono text-[10px] uppercase tracking-wider transition-colors ${
                        taskType === mode
                          ? 'bg-white text-[#141313] font-semibold'
                          : 'text-[#8e9192] hover:text-white'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          {/* Feature Selection */}
          <Panel
            title="Features"
            subtitle="Independent variables for training"
            icon={<Database size={14} />}
            actions={
              <Badge tone="muted">
                {featureCols.length} / {Math.max(0, allCols.length - 1)} Selected
              </Badge>
            }
          >
            <div className="flex flex-col gap-2.5">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8e9192]" />
                <input
                  value={featureSearch}
                  onChange={(e) => setFeatureSearch(e.target.value)}
                  placeholder="Filter columns..."
                  className="w-full bg-[#0e0e0e] border border-[#262626] rounded pl-8 pr-3 py-1.5 font-mono text-xs text-white placeholder:text-[#8e9192] focus:outline-none focus:border-white"
                />
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setFeatureCols(allCols.filter((c) => c !== targetCol))}
                  className="px-2 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[10px] text-[#c4c7c8]"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFeatureCols(
                      allCols.filter(
                        (c) =>
                          c !== targetCol &&
                          profile?.column_statistics?.[c]?.type === 'numeric'
                      )
                    )
                  }
                  className="px-2 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[10px] text-[#c4c7c8]"
                >
                  Numeric Only
                </button>
                <button
                  type="button"
                  onClick={() => setFeatureCols([])}
                  className="px-2 py-1 rounded border border-[#262626] bg-[#141313] hover:bg-[#2a2a2a] font-mono text-[10px] text-[#c4c7c8]"
                >
                  Clear
                </button>
              </div>

              <div className="bg-[#0e0e0e] border border-[#262626] rounded max-h-64 overflow-y-auto p-1.5 flex flex-col gap-0.5">
                {filteredFeatureList.map((col) => {
                  const isTarget = col === targetCol;
                  const checked = featureCols.includes(col);
                  const dtype = profile?.data_types?.[col] ?? '';
                  return (
                    <label
                      key={col}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded transition-colors ${
                        isTarget
                          ? 'opacity-35 cursor-not-allowed'
                          : 'cursor-pointer hover:bg-[#2a2a2a]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={isTarget}
                        checked={checked}
                        onChange={() => toggleFeature(col)}
                        className="accent-white w-3.5 h-3.5 rounded-xs"
                      />
                      <span className="font-mono text-xs text-white truncate flex-1">
                        {col}
                      </span>
                      <span className="font-mono text-[10px] text-[#8e9192]">
                        {isTarget ? 'TARGET' : dtype}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </Panel>
        </div>

        {/* RIGHT COLUMN (Steps 3 & 4) */}
        <div className="xl:col-span-8 flex flex-col gap-4">
          {/* Pipeline Preprocessing */}
          <Panel
            title="Pipeline Preprocessing"
            subtitle="Automated cleaning, encoding, and scaling transformations applied prior to split"
            icon={<Sparkles size={14} />}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Missing Values Radio Box */}
              <div className="p-3.5 border border-[#262626] rounded bg-[#0e0e0e]">
                <div className="font-mono text-[10px] uppercase tracking-widest text-[#8e9192] mb-2.5">
                  Missing Values Strategy
                </div>
                <div className="flex flex-col gap-2">
                  {(
                    [
                      { id: 'median', label: 'Impute Numeric (Median)' },
                      { id: 'mean', label: 'Impute Numeric (Mean)' },
                      { id: 'drop', label: 'Drop Rows with Nulls' },
                      { id: 'none', label: 'Ignore (Fail if Nulls Exist)' },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-center gap-2.5 cursor-pointer py-0.5"
                    >
                      <input
                        type="radio"
                        name="missing_strategy"
                        checked={missingStrategy === opt.id}
                        onChange={() => setMissingStrategy(opt.id)}
                        className="accent-white"
                      />
                      <span
                        className={`font-mono text-xs ${
                          missingStrategy === opt.id ? 'text-white' : 'text-[#8e9192]'
                        }`}
                      >
                        {opt.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Transformations & Scaling */}
              <div className="p-3.5 border border-[#262626] rounded bg-[#0e0e0e] flex flex-col justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-widest text-[#8e9192] mb-2.5">
                    Transformations
                  </div>
                  <div className="flex flex-col gap-2.5">
                    {[
                      {
                        label: 'One-Hot Encode Categorical',
                        value: oneHotEncode,
                        toggle: () => setOneHotEncode((v) => !v),
                      },
                      {
                        label: 'Impute Categorical (Mode)',
                        value: fillCategoricalMode,
                        toggle: () => setFillCategoricalMode((v) => !v),
                      },
                      {
                        label: 'Drop Duplicate Rows',
                        value: dropDuplicates,
                        toggle: () => setDropDuplicates((v) => !v),
                      },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={item.toggle}
                        className="flex items-center justify-between text-left group"
                      >
                        <span
                          className={`font-mono text-xs ${
                            item.value ? 'text-white' : 'text-[#8e9192]'
                          }`}
                        >
                          {item.label}
                        </span>
                        <span
                          className={`relative inline-flex w-8 h-4 rounded-full transition-colors ${
                            item.value ? 'bg-white' : 'bg-[#262626]'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-3 h-3 rounded-full transition-transform ${
                              item.value
                                ? 'translate-x-4.5 bg-[#141313]'
                                : 'translate-x-0.5 bg-[#8e9192]'
                            }`}
                          />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#262626]">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-[#8e9192] mb-1.5">
                    Numeric Feature Scaling
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-[#141313] border border-[#262626] rounded p-1">
                    {(
                      [
                        { id: 'none', label: 'None' },
                        { id: 'standard', label: 'Standard' },
                        { id: 'normalize', label: 'MinMax' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setScalingStrategy(s.id)}
                        className={`py-1 rounded font-mono text-[10px] transition-colors ${
                          scalingStrategy === s.id
                            ? 'bg-white text-[#141313] font-semibold'
                            : 'text-[#8e9192] hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Smart Guidance Banners */}
            {((hasCategoricalSelected && !oneHotEncode) ||
              (hasMissingInSelected && missingStrategy === 'none')) && (
              <div className="mt-3 bg-amber-500/10 border border-amber-500/25 rounded px-3 py-2 font-mono text-[11px] text-amber-300 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                {hasCategoricalSelected && !oneHotEncode
                  ? 'Categorical columns selected — enable One-Hot Encode Categorical for scikit-learn compatibility.'
                  : 'Missing values detected in selected columns — choose Impute or Drop Rows.'}
              </div>
            )}
          </Panel>

          {/* Algorithm Selection & Hyperparameters */}
          <section className="bg-[#201f1f] border border-[#262626] rounded overflow-hidden">
            <div className="p-4 border-b border-[#262626] bg-[#141313] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Cpu size={15} className="text-[#8e9192]" />
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-white">
                  Algorithm Selection
                </h3>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {availableAlgos.map((algo) => (
                  <button
                    key={algo.id}
                    type="button"
                    onClick={() => setModelType(algo.id)}
                    className={`px-2.5 py-1 rounded font-mono text-[11px] border transition-colors ${
                      modelType === algo.id
                        ? 'bg-white text-[#141313] border-white font-semibold'
                        : 'bg-[#0e0e0e] text-[#c4c7c8] border-[#262626] hover:text-white hover:border-[#444748]'
                    }`}
                  >
                    {algo.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 flex flex-col gap-4">
              {activeAlgoSpec && (
                <p className="font-mono text-[11px] text-[#8e9192]">
                  {activeAlgoSpec.description}
                </p>
              )}

              {/* Run Name & Test Split */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-[11px] text-[#c4c7c8] mb-1.5">
                    Model Run Name (optional)
                  </label>
                  <input
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    placeholder={`e.g. ${modelType}_v1`}
                    className="w-full bg-[#0e0e0e] border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white placeholder:text-[#8e9192] focus:outline-none focus:border-white"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-mono text-[11px] mb-1.5">
                    <span className="text-[#c4c7c8]">Test Split Ratio</span>
                    <span className="text-white tabular-nums">
                      {Math.round(testSize * 100)}% ({estTrainRows} train / {estTestRows} test)
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="0.4"
                    step="0.05"
                    value={testSize}
                    onChange={(e) => setTestSize(parseFloat(e.target.value))}
                    className="w-full accent-white h-1.5 bg-[#262626] rounded-lg cursor-pointer mt-2"
                  />
                </div>
              </div>

              {/* Dynamic Hyperparameters */}
              {activeAlgoSpec && activeAlgoSpec.hyperparameters.length > 0 && (
                <div className="pt-3 border-t border-[#262626] grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeAlgoSpec.hyperparameters.map((hp) => {
                    const currentVal = hyperparams[hp.name] ?? hp.default;
                    return (
                      <div key={hp.name} className="flex flex-col gap-1.5">
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-[#c4c7c8]">{hp.label}</span>
                          <span className="text-white tabular-nums">{String(currentVal)}</span>
                        </div>

                        {hp.type === 'select' ? (
                          <select
                            value={String(currentVal)}
                            onChange={(e) =>
                              setHyperparams((prev) => ({
                                ...prev,
                                [hp.name]: e.target.value,
                              }))
                            }
                            className="w-full bg-[#0e0e0e] border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-white"
                          >
                            {hp.options?.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="range"
                            min={hp.min}
                            max={hp.max}
                            step={hp.step}
                            value={Number(currentVal)}
                            onChange={(e) => {
                              const parsed =
                                hp.type === 'float'
                                  ? parseFloat(e.target.value)
                                  : parseInt(e.target.value, 10);
                              setHyperparams((prev) => ({
                                ...prev,
                                [hp.name]: parsed,
                              }));
                            }}
                            className="w-full accent-white h-1.5 bg-[#262626] rounded-lg cursor-pointer"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {error && (
                <div className="bg-red-500/10 border border-red-500/30 rounded px-3 py-2.5 text-xs font-mono text-red-300 flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  {error}
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  onClick={handleTrain}
                  disabled={loading}
                  className="w-full sm:w-auto px-6 py-2.5 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-[#141313]/30 border-t-[#141313] rounded-full animate-spin" />
                      Training Model...
                    </>
                  ) : (
                    <>
                      <Play size={13} fill="currentColor" />
                      Initialize Training Run
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* EVALUATION RESULT PANEL */}
      {result && (
        <Panel
          title="Evaluation Summary"
          icon={<CheckCircle2 size={15} className="text-emerald-400" />}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{result.model_type}</Badge>
              <Badge tone="info">{result.task_type}</Badge>
              {result.training_time_ms !== undefined && (
                <Badge tone="muted">{result.training_time_ms} ms</Badge>
              )}
            </div>
          }
        >
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {scalarMetricEntries.map(([key, val]) => (
                <div
                  key={key}
                  className="bg-[#141313] border border-[#262626] rounded p-4 flex flex-col gap-1"
                >
                  <span className="font-mono text-[10px] uppercase tracking-widest text-[#8e9192]">
                    {key.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">
                    {typeof val === 'number'
                      ? result.task_type === 'classification'
                        ? `${(val * 100).toFixed(2)}%`
                        : val.toFixed(4)
                      : String(val)}
                  </span>
                </div>
              ))}
            </div>

            {/* Visual Confusion Matrix */}
            {Array.isArray(confusionMatrix) && confusionMatrix.length > 0 && (
              <div className="bg-[#141313] border border-[#262626] rounded p-4">
                <div className="font-mono text-xs font-semibold text-white uppercase tracking-wider mb-1">
                  Confusion Matrix
                </div>
                <p className="font-mono text-[11px] text-[#8e9192] mb-3">
                  Rows: Actual Class · Columns: Predicted Class (Test N = {result.test_set_size})
                </p>

                <div className="overflow-x-auto">
                  <table className="border-collapse font-mono text-xs">
                    <thead>
                      <tr>
                        <th className="p-2 text-left text-[#8e9192]">Actual \ Pred</th>
                        {confusionMatrix[0].map((_, cIdx) => (
                          <th key={cIdx} className="p-2 text-center text-[#c4c7c8]">
                            {result.class_labels?.[cIdx] ?? `C${cIdx}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const maxCell = Math.max(
                          1,
                          ...confusionMatrix.flat().map((n) => Number(n) || 0)
                        );
                        return confusionMatrix.map((row, rIdx) => (
                          <tr key={rIdx}>
                            <td className="p-2 pr-4 text-[#c4c7c8] font-medium">
                              {result.class_labels?.[rIdx] ?? `C${rIdx}`}
                            </td>
                            {row.map((cell, cIdx) => {
                              const isDiag = rIdx === cIdx;
                              const intensity = Math.max(0.12, cell / maxCell);
                              const bg = isDiag
                                ? `rgba(52, 211, 153, ${intensity * 0.55})`
                                : cell > 0
                                ? `rgba(248, 113, 113, ${intensity * 0.45})`
                                : '#0e0e0e';
                              return (
                                <td
                                  key={cIdx}
                                  style={{ backgroundColor: bg }}
                                  className="px-5 py-3 text-center border border-[#262626] text-white font-semibold tabular-nums"
                                >
                                  {cell}
                                </td>
                              );
                            })}
                          </tr>
                        ));
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#262626]">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={handleExport}
                  disabled={exportLoading}
                  className="px-4 py-2 rounded border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-mono text-xs font-semibold flex items-center gap-2 transition-colors"
                >
                  {exportLoading ? (
                    <span className="w-3.5 h-3.5 border-2 border-emerald-300/30 border-t-emerald-300 rounded-full animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  Export Model (.pkl)
                </button>
                {exportedFile && (
                  <span className="font-mono text-xs text-emerald-400">
                    Saved as {exportedFile}
                  </span>
                )}
              </div>

              <button
                onClick={() => navigate('/predict')}
                className="px-4 py-2 rounded bg-white text-[#141313] hover:bg-[#e5e2e1] font-mono text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Zap size={13} />
                Test Model in Predict
              </button>
            </div>
          </div>
        </Panel>
      )}

      {/* SESSION EXPERIMENT HISTORY */}
      {experiments.length > 0 && (
        <Panel
          title="Session Experiment Runs"
          subtitle="Compare trained models across this workspace session"
          icon={<History size={14} />}
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead className="bg-[#141313] border-b border-[#262626] text-[#8e9192]">
                <tr>
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Algorithm</th>
                  <th className="px-4 py-2.5">Target</th>
                  <th className="px-4 py-2.5 text-right">Features</th>
                  <th className="px-4 py-2.5 text-right">Primary Metric</th>
                  <th className="px-4 py-2.5 text-right">Secondary Metric</th>
                  <th className="px-4 py-2.5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626]">
                {experiments.map((exp) => {
                  const isClf = exp.task_type === 'classification';
                  const pLabel = isClf ? 'Acc' : 'R²';
                  const pVal = isClf
                    ? exp.metrics.accuracy !== undefined
                      ? `${(exp.metrics.accuracy * 100).toFixed(2)}%`
                      : '—'
                    : exp.metrics.r2_score !== undefined
                    ? exp.metrics.r2_score.toFixed(4)
                    : '—';

                  const sLabel = isClf ? 'F1' : 'RMSE';
                  const sVal = isClf
                    ? exp.metrics.f1_score !== undefined
                      ? `${(exp.metrics.f1_score * 100).toFixed(2)}%`
                      : '—'
                    : exp.metrics.rmse !== undefined
                    ? exp.metrics.rmse.toFixed(4)
                    : '—';

                  return (
                    <tr key={exp.id} className="hover:bg-[#2a2a2a]/50">
                      <td className="px-4 py-2.5 text-[#8e9192]">#{exp.id}</td>
                      <td className="px-4 py-2.5 text-white font-semibold">{exp.model_name}</td>
                      <td className="px-4 py-2.5 text-[#c4c7c8]">{exp.model_type}</td>
                      <td className="px-4 py-2.5 text-[#8e9192]">{exp.target_column}</td>
                      <td className="px-4 py-2.5 text-right text-[#c4c7c8] tabular-nums">
                        {exp.feature_count}
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-400 tabular-nums">
                        {pLabel}: {pVal}
                      </td>
                      <td className="px-4 py-2.5 text-right text-sky-400 tabular-nums">
                        {sLabel}: {sVal}
                      </td>
                      <td className="px-4 py-2.5 text-right text-[#8e9192] tabular-nums">
                        {exp.duration_ms} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
