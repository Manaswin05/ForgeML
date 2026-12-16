import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

const api = axios.create({
  baseURL: API_BASE,
});

// ── Types ──────────────────────────────────────────────────────────

export interface DatasetInfo {
  rows: number;
  columns: number;
  column_names: string[];
  data_types: Record<string, string>;
  memory_usage_mb: number;
}

export interface UploadResponse {
  status: string;
  filename?: string;
  info: DatasetInfo;
  preview: Record<string, unknown>[];
}

export interface SessionStatus {
  status: string;
  has_data: boolean;
  has_model: boolean;
  data_rows: number;
  data_columns?: number;
  dataset_name?: string | null;
  model_type: string | null;
  model_name?: string | null;
  task_type: string | null;
  target_col?: string | null;
  feature_cols?: string[];
  original_feature_cols?: string[];
  experiments_count?: number;
}

export interface DatasetSearchResult {
  name: string;
  repository: string;
  url: string;
  source: string;
  html_url: string;
  is_external?: boolean;
}

export interface AnalysisRequest {
  feature_columns: string[];
  target_column: string;
}

export interface ModelComparison {
  model: string;
  metric1_name: string;
  metric1_value: string;
  metric2_name: string;
  metric2_value: string;
}

export interface AnalysisResponse {
  status: string;
  correlation_matrix: string | null;
  pairplot: string | null;
  boxplots: string | null;
  model_comparisons: ModelComparison[];
}

export interface CleaningOperations {
  drop_duplicates?: boolean;
  drop_missing_values?: boolean;
  fill_numeric_mean?: boolean;
  fill_numeric_median?: boolean;
  fill_categorical_mode?: boolean;
  one_hot_encode?: boolean;
  standard_scale?: boolean;
  normalize?: boolean;
}

export interface TrainingRequest {
  feature_columns: string[];
  target_column: string;
  model_type: string;
  model_name?: string;
  task_type?: string;
  test_size: number;
  cleaning_operations: CleaningOperations;
  hyperparameters: Record<string, unknown>;
}

export interface TrainingMetrics {
  accuracy?: number;
  precision?: number;
  recall?: number;
  f1_score?: number;
  confusion_matrix?: number[][];
  mae?: number;
  mse?: number;
  rmse?: number;
  r2_score?: number;
  [key: string]: number | number[][] | undefined;
}

export interface TrainingResponse {
  status: string;
  task_type: string;
  model_type: string;
  model_name?: string;
  target_column?: string;
  feature_columns?: string[];
  original_feature_columns?: string[];
  metrics: TrainingMetrics;
  class_labels?: string[];
  train_set_size: number;
  test_set_size: number;
  training_time_ms?: number;
}

export interface ExperimentRecord {
  id: number;
  timestamp: string;
  model_name: string;
  model_type: string;
  task_type: string;
  target_column: string;
  feature_count: number;
  encoded_feature_count: number;
  test_size: number;
  train_set_size: number;
  test_set_size: number;
  metrics: TrainingMetrics;
  class_labels?: string[];
  hyperparameters: Record<string, unknown>;
  cleaning_operations: CleaningOperations;
  duration_ms: number;
}

export interface HyperparamSpec {
  name: string;
  label: string;
  type: 'int' | 'int_nullable' | 'float' | 'select';
  default: number | string;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}

export interface AlgorithmSpec {
  id: string;
  label: string;
  description: string;
  hyperparameters: HyperparamSpec[];
}

export interface AlgorithmsResponse {
  status: string;
  algorithms: {
    classification: AlgorithmSpec[];
    regression: AlgorithmSpec[];
  };
}

export interface PredictionResponse {
  status: string;
  prediction: string | number;
  confidence: number | null;
  probabilities?: Record<string, number> | null;
}

export interface HistogramBin {
  range: string;
  count: number;
}

export interface CategoryValueCount {
  value: string;
  count: number;
  pct: number;
}

export interface ColumnStatistic {
  type: 'numeric' | 'categorical';
  is_boolean?: boolean;
  count: number;
  missing: number;
  missing_pct: number;
  unique_values: number;
  unique_pct: number;
  min?: number | null;
  q25?: number | null;
  median?: number | null;
  q75?: number | null;
  max?: number | null;
  mean?: number | null;
  std?: number | null;
  skew?: number | null;
  zeros?: number;
  outliers_iqr?: number;
  histogram?: HistogramBin[];
  top?: string | null;
  top_freq?: number;
  top_pct?: number;
  top_values?: CategoryValueCount[];
}

export interface DatasetInsight {
  level: 'info' | 'warning' | 'alert';
  title: string;
  detail: string;
}

export interface HighCorrelationPair {
  col1: string;
  col2: string;
  correlation: number;
}

export interface ProfileResponse {
  rows: number;
  columns: number;
  column_names: string[];
  data_types: Record<string, string>;
  descriptive_stats: Record<string, Record<string, number | null>>;
  missing_values: Record<string, number>;
  missing_total: number;
  completeness_pct: number;
  duplicates: number;
  memory_usage_mb: number;
  type_counts: {
    numeric: number;
    categorical: number;
  };
  column_statistics: Record<string, ColumnStatistic>;
  correlation_matrix: Record<string, Record<string, number | null>>;
  high_correlations: HighCorrelationPair[];
  insights: DatasetInsight[];
}

export interface SavedModelInfo {
  filename: string;
  size_kb: number;
  model_type: string | null;
  task_type: string | null;
  feature_columns: string[];
  target_column: string | null;
  custom_name: string;
}

// ── API Calls ──────────────────────────────────────────────────────

export const apiService = {
  getHealth: () => api.get<{ status: string }>('/health'),
  getStatus: () => api.get<SessionStatus>('/status'),
  resetSession: () => api.delete('/reset'),

  uploadDataset: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<UploadResponse>('/upload', form);
  },

  loadDatasetFromUrl: (url: string, name?: string) =>
    api.post<UploadResponse>('/load_dataset_url', { url, name }),

  getPreview: (limit = 25) =>
    api.get<UploadResponse>(`/preview?limit=${limit}`),

  getProfile: () => api.get<ProfileResponse>('/profile'),

  getAlgorithms: () => api.get<AlgorithmsResponse>('/algorithms'),

  getExperiments: () =>
    api.get<{ status: string; experiments: ExperimentRecord[] }>('/experiments'),

  searchDatasets: (query: string) =>
    api.get<{ status: string; results: DatasetSearchResult[] }>(
      `/search_datasets?query=${encodeURIComponent(query)}`
    ),

  generateAnalysis: (data: AnalysisRequest) =>
    api.post<AnalysisResponse>('/analysis', data),

  trainModel: (data: TrainingRequest) =>
    api.post<TrainingResponse>('/train', data),

  getSampleRow: () =>
    api.get<{ status: string; row: Record<string, unknown> | null }>('/sample_row'),

  predict: (data: Record<string, unknown>) =>
    api.post<PredictionResponse>('/predict', { data }),

  listSavedModels: () =>
    api.get<{ status: string; models: SavedModelInfo[] }>('/models'),

  loadSavedModel: (filename: string) =>
    api.post<{
      status: string;
      message: string;
      model_name: string;
      model_type: string | null;
      task_type: string | null;
      feature_columns: string[];
      target_column: string | null;
    }>(`/models/load/${encodeURIComponent(filename)}`),

  uploadModel: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<{
      status: string;
      message: string;
      model_name: string;
      model_type: string | null;
      task_type: string | null;
      feature_columns: string[];
      target_column: string | null;
    }>('/upload_model', form);
  },

  exportModel: () =>
    api.post<{ status: string; filepath: string; filename: string }>('/export'),

  downloadModel: (filename: string) =>
    `${API_BASE}/download/${encodeURIComponent(filename)}`,
};
