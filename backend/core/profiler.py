import pandas as pd
import numpy as np
from typing import Dict, Any, List


class DatasetProfiler:
    """Generates detailed dataset statistics, distributions, and automated data quality insights."""

    @staticmethod
    def _make_json_serializable(value):
        """Convert numpy/pandas types to JSON-serializable types."""
        if isinstance(value, dict):
            return {k: DatasetProfiler._make_json_serializable(v) for k, v in value.items()}
        if isinstance(value, list):
            return [DatasetProfiler._make_json_serializable(v) for v in value]
        if isinstance(value, (np.integer,)):
            return int(value)
        if isinstance(value, (np.floating, float)):
            if np.isinf(value) or np.isnan(value):
                return None
            return float(value)
        if isinstance(value, (np.bool_, bool)):
            return bool(value)
        try:
            if pd.isna(value):
                return None
        except (TypeError, ValueError):
            pass
        return value

    @staticmethod
    def _safe_float(val) -> Any:
        if val is None:
            return None
        try:
            f = float(val)
            if np.isnan(f) or np.isinf(f):
                return None
            return round(f, 4)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def get_descriptive_stats(df: pd.DataFrame) -> Dict[str, Any]:
        """Get df.describe() as dictionary."""
        stats = df.describe(include="all").to_dict()
        return DatasetProfiler._make_json_serializable(stats)

    @staticmethod
    def get_missing_values(df: pd.DataFrame) -> Dict[str, int]:
        """Get count of missing values per column."""
        return {k: int(v) for k, v in df.isnull().sum().to_dict().items()}

    @staticmethod
    def get_duplicate_count(df: pd.DataFrame) -> int:
        """Get total duplicate row count."""
        return int(df.duplicated().sum())

    @staticmethod
    def get_memory_usage(df: pd.DataFrame) -> Dict[str, float]:
        """Get memory usage per column in MB."""
        memory_usage = (df.memory_usage(deep=True) / 1024**2).to_dict()
        return {k: round(float(v), 4) for k, v in memory_usage.items()}

    @staticmethod
    def _build_histogram(clean: pd.Series, unique_count: int) -> List[Dict[str, Any]]:
        if clean.empty:
            return []
        c_min = float(clean.min())
        c_max = float(clean.max())
        if c_min == c_max:
            return [{"range": f"{c_min:.4g}", "count": int(len(clean))}]

        bins = min(10, max(2, unique_count))
        counts, edges = np.histogram(clean.to_numpy(dtype=float), bins=bins)
        result = []
        for i in range(len(counts)):
            lo = edges[i]
            hi = edges[i + 1]
            result.append({
                "range": f"{lo:.3g}–{hi:.3g}",
                "count": int(counts[i]),
            })
        return result

    @staticmethod
    def get_column_statistics(df: pd.DataFrame) -> Dict[str, Any]:
        """Get detailed per-column statistics, quartiles, histograms, and top categories."""
        total_rows = max(1, len(df))
        stats: Dict[str, Any] = {}

        for col in df.columns:
            series = df[col]
            missing = int(series.isnull().sum())
            non_null_count = int(len(series) - missing)
            missing_pct = round(missing / total_rows * 100, 2)
            unique_values = int(series.nunique(dropna=True))
            unique_pct = round(unique_values / max(1, non_null_count) * 100, 1) if non_null_count > 0 else 0.0

            is_bool = pd.api.types.is_bool_dtype(series)
            is_num = pd.api.types.is_numeric_dtype(series) and not is_bool

            if is_num:
                clean = series.replace([np.inf, -np.inf], np.nan).dropna()
                if not clean.empty:
                    q25 = float(clean.quantile(0.25))
                    median = float(clean.quantile(0.50))
                    q75 = float(clean.quantile(0.75))
                    iqr = q75 - q25
                    if iqr > 0:
                        lower = q25 - 1.5 * iqr
                        upper = q75 + 1.5 * iqr
                        outliers_iqr = int(((clean < lower) | (clean > upper)).sum())
                    else:
                        outliers_iqr = 0
                    skew_val = DatasetProfiler._safe_float(clean.skew()) if len(clean) >= 3 else None
                    zeros = int((clean == 0).sum())
                    histogram = DatasetProfiler._build_histogram(clean, unique_values)
                    col_min = DatasetProfiler._safe_float(clean.min())
                    col_max = DatasetProfiler._safe_float(clean.max())
                    col_mean = DatasetProfiler._safe_float(clean.mean())
                    col_std = DatasetProfiler._safe_float(clean.std())
                else:
                    q25 = median = q75 = None
                    outliers_iqr = zeros = 0
                    skew_val = col_min = col_max = col_mean = col_std = None
                    histogram = []

                stats[col] = {
                    "type": "numeric",
                    "count": non_null_count,
                    "missing": missing,
                    "missing_pct": missing_pct,
                    "unique_values": unique_values,
                    "unique_pct": unique_pct,
                    "min": col_min,
                    "q25": DatasetProfiler._safe_float(q25),
                    "median": DatasetProfiler._safe_float(median),
                    "q75": DatasetProfiler._safe_float(q75),
                    "max": col_max,
                    "mean": col_mean,
                    "std": col_std,
                    "skew": skew_val,
                    "zeros": zeros,
                    "outliers_iqr": outliers_iqr,
                    "histogram": histogram,
                }
            else:
                vc = series.dropna().astype(str).value_counts()
                top_val = str(vc.index[0]) if not vc.empty else None
                top_freq = int(vc.iloc[0]) if not vc.empty else 0
                top_pct = round(top_freq / max(1, non_null_count) * 100, 1) if non_null_count > 0 else 0.0
                top_values = [
                    {
                        "value": str(idx),
                        "count": int(cnt),
                        "pct": round(int(cnt) / max(1, non_null_count) * 100, 1),
                    }
                    for idx, cnt in vc.head(8).items()
                ]

                stats[col] = {
                    "type": "categorical",
                    "is_boolean": bool(is_bool),
                    "count": non_null_count,
                    "missing": missing,
                    "missing_pct": missing_pct,
                    "unique_values": unique_values,
                    "unique_pct": unique_pct,
                    "top": top_val,
                    "top_freq": top_freq,
                    "top_pct": top_pct,
                    "top_values": top_values,
                }

        return stats

    @staticmethod
    def get_correlation_matrix(df: pd.DataFrame) -> Dict[str, Dict[str, float]]:
        """Get correlation matrix for numeric columns."""
        numeric_df = df.select_dtypes(include=[np.number]).copy()
        # Exclude boolean columns from Pearson numeric correlation matrix
        bool_cols = numeric_df.select_dtypes(include=[bool]).columns
        if len(bool_cols) > 0:
            numeric_df = numeric_df.drop(columns=bool_cols)
        if numeric_df.empty:
            return {}
        corr = numeric_df.corr().to_dict()
        return DatasetProfiler._make_json_serializable(corr)

    @staticmethod
    def get_high_correlations(corr_matrix: Dict[str, Dict[str, Any]], threshold: float = 0.5) -> List[Dict[str, Any]]:
        """Extract strongest pairwise correlations above threshold."""
        pairs: List[Dict[str, Any]] = []
        cols = list(corr_matrix.keys())
        for i in range(len(cols)):
            for j in range(i + 1, len(cols)):
                c1, c2 = cols[i], cols[j]
                val = corr_matrix[c1].get(c2)
                if val is not None and abs(val) >= threshold:
                    pairs.append({
                        "col1": c1,
                        "col2": c2,
                        "correlation": round(float(val), 4),
                    })
        pairs.sort(key=lambda x: abs(x["correlation"]), reverse=True)
        return pairs[:10]

    @staticmethod
    def generate_insights(
        df: pd.DataFrame,
        col_stats: Dict[str, Any],
        duplicates: int,
        high_corrs: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """Generate automated human-readable data quality and modeling insights."""
        insights: List[Dict[str, Any]] = []
        rows = len(df)

        # Completeness & missing columns
        high_missing = [c for c, s in col_stats.items() if s["missing_pct"] >= 20]
        some_missing = [c for c, s in col_stats.items() if 0 < s["missing_pct"] < 20]
        if high_missing:
            insights.append({
                "level": "alert",
                "title": f"{len(high_missing)} column(s) have >20% missing data",
                "detail": f"Columns: {', '.join(high_missing[:5])}. Consider dropping or carefully imputing before training.",
            })
        elif some_missing:
            insights.append({
                "level": "warning",
                "title": f"{len(some_missing)} column(s) contain missing values",
                "detail": f"Columns: {', '.join(some_missing[:6])}. Enable Median/Mean/Mode imputation in Train Pipeline.",
            })
        else:
            insights.append({
                "level": "info",
                "title": "100% complete dataset — zero missing cells",
                "detail": "No null imputation needed prior to modeling.",
            })

        # Duplicates
        if duplicates > 0:
            pct = round(duplicates / max(1, rows) * 100, 1)
            insights.append({
                "level": "warning",
                "title": f"{duplicates:,} duplicate rows detected ({pct}%)",
                "detail": "Duplicate records can bias evaluation metrics. Keep 'Drop Duplicate Rows' enabled.",
            })

        # Constant / zero-variance
        constant_cols = [c for c, s in col_stats.items() if s["unique_values"] <= 1]
        if constant_cols:
            insights.append({
                "level": "warning",
                "title": f"{len(constant_cols)} constant column(s) found",
                "detail": f"{', '.join(constant_cols[:5])} carry no variance and can be excluded from features.",
            })

        # Identifier-like columns
        id_cols = [
            c for c, s in col_stats.items()
            if rows >= 20
            and s["unique_pct"] >= 98
            and (s["type"] == "categorical" or "int" in str(df[c].dtype))
        ]
        if id_cols:
            insights.append({
                "level": "warning",
                "title": f"Potential identifier column(s): {', '.join(id_cols[:4])}",
                "detail": "Near-100% unique values often act as row IDs and can cause overfitting or slow one-hot encoding.",
            })

        # Skewed numeric columns
        skewed_cols = [
            (c, s["skew"]) for c, s in col_stats.items()
            if s["type"] == "numeric" and s.get("skew") is not None and abs(s["skew"]) >= 1.5
        ]
        if skewed_cols:
            names = ", ".join(f"{c} ({sk:+.1f})" for c, sk in skewed_cols[:4])
            insights.append({
                "level": "info",
                "title": f"{len(skewed_cols)} heavily skewed numeric feature(s)",
                "detail": f"Skewness detected in {names}. Tree ensembles handle skew well; linear models benefit from scaling.",
            })

        # Multicollinearity
        strong_corrs = [p for p in high_corrs if abs(p["correlation"]) >= 0.85]
        if strong_corrs:
            top_pair = strong_corrs[0]
            insights.append({
                "level": "info",
                "title": f"Strong correlation ({top_pair['correlation']:+.2f}) between {top_pair['col1']} & {top_pair['col2']}",
                "detail": f"{len(strong_corrs)} feature pair(s) share |r| >= 0.85. Consider Ridge regularization or pruning redundant features.",
            })

        return insights

    @staticmethod
    def get_full_profile(df: pd.DataFrame) -> Dict[str, Any]:
        """Get complete dataset profile with rich descriptions and automated insights."""
        rows = len(df)
        cols = len(df.columns)
        missing_values = DatasetProfiler.get_missing_values(df)
        total_missing = sum(missing_values.values())
        completeness_pct = round((1.0 - (total_missing / max(1, rows * cols))) * 100, 2)
        duplicates = DatasetProfiler.get_duplicate_count(df)
        col_stats = DatasetProfiler.get_column_statistics(df)
        corr_matrix = DatasetProfiler.get_correlation_matrix(df)
        high_corrs = DatasetProfiler.get_high_correlations(corr_matrix)
        insights = DatasetProfiler.generate_insights(df, col_stats, duplicates, high_corrs)

        numeric_count = sum(1 for s in col_stats.values() if s["type"] == "numeric")
        categorical_count = cols - numeric_count

        return {
            "rows": rows,
            "columns": cols,
            "column_names": df.columns.tolist(),
            "data_types": {k: str(v) for k, v in df.dtypes.to_dict().items()},
            "descriptive_stats": DatasetProfiler.get_descriptive_stats(df),
            "missing_values": missing_values,
            "missing_total": total_missing,
            "completeness_pct": completeness_pct,
            "duplicates": duplicates,
            "memory_usage_mb": round(float(df.memory_usage(deep=True).sum()) / 1024**2, 4),
            "type_counts": {
                "numeric": numeric_count,
                "categorical": categorical_count,
            },
            "column_statistics": col_stats,
            "correlation_matrix": corr_matrix,
            "high_correlations": high_corrs,
            "insights": insights,
        }
