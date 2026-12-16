import pandas as pd
import numpy as np
from sklearn.preprocessing import StandardScaler, MinMaxScaler
from typing import Dict, Any, List, Optional


class DataCleaner:
    """Handles data cleaning and preprocessing operations safely without leaking/corrupting targets."""

    def __init__(self, df: pd.DataFrame, target_col: Optional[str] = None):
        self.df = df.copy()
        self.target_col = target_col
        self.pipeline = None
        self.scaler = None
        self.encoder = None
        self.operations: Dict[str, bool] = {}
        self.fill_values: Dict[str, Any] = {}
        self.encoded_categorical_cols: List[str] = []
        self.scaled_cols: List[str] = []
        self.feature_cols_after: List[str] = []
        self.numeric_cols = self._get_numeric_cols()
        self.categorical_cols = self._get_categorical_cols()

    def _feature_columns(self) -> List[str]:
        if self.target_col and self.target_col in self.df.columns:
            return [c for c in self.df.columns if c != self.target_col]
        return list(self.df.columns)

    def _get_numeric_cols(self) -> List[str]:
        """Get numeric feature columns (excluding target)."""
        feats = self._feature_columns()
        return self.df[feats].select_dtypes(include=[np.number]).columns.tolist()

    def _get_categorical_cols(self) -> List[str]:
        """Get categorical feature columns (excluding target)."""
        feats = self._feature_columns()
        return self.df[feats].select_dtypes(exclude=[np.number]).columns.tolist()

    def drop_duplicates(self) -> pd.DataFrame:
        """Drop duplicate rows."""
        self.df = self.df.drop_duplicates()
        return self.df

    def drop_missing_values(self) -> pd.DataFrame:
        """Drop rows with any missing values."""
        self.df = self.df.dropna()
        return self.df

    def fill_numeric_mean(self) -> pd.DataFrame:
        """Fill missing numeric feature values with mean."""
        numeric_cols = self._get_numeric_cols()
        for col in numeric_cols:
            mean_val = self.df[col].mean()
            if pd.notna(mean_val):
                self.fill_values[col] = float(mean_val)
                self.df[col] = self.df[col].fillna(mean_val)
        return self.df

    def fill_numeric_median(self) -> pd.DataFrame:
        """Fill missing numeric feature values with median."""
        numeric_cols = self._get_numeric_cols()
        for col in numeric_cols:
            median_val = self.df[col].median()
            if pd.notna(median_val):
                self.fill_values[col] = float(median_val)
                self.df[col] = self.df[col].fillna(median_val)
        return self.df

    def fill_categorical_mode(self) -> pd.DataFrame:
        """Fill missing categorical feature values with mode."""
        cat_cols = self._get_categorical_cols()
        for col in cat_cols:
            modes = self.df[col].mode()
            if not modes.empty:
                mode_val = modes.iloc[0]
                self.fill_values[col] = mode_val
                self.df[col] = self.df[col].fillna(mode_val)
        return self.df

    def one_hot_encode(self) -> pd.DataFrame:
        """Apply one-hot encoding to categorical feature columns (never target)."""
        categorical_cols = self._get_categorical_cols()
        if categorical_cols:
            self.encoded_categorical_cols = list(categorical_cols)
            target_series = self.df[self.target_col].copy() if self.target_col and self.target_col in self.df.columns else None
            feature_df = self.df[self._feature_columns()]
            encoded_df = pd.get_dummies(feature_df, columns=categorical_cols, drop_first=True, dtype=int)
            if target_series is not None:
                encoded_df[self.target_col] = target_series.values
            self.df = encoded_df
        return self.df

    def standard_scale(self) -> pd.DataFrame:
        """Apply standard scaling to numeric feature columns (excluding target)."""
        numeric_cols = self._get_numeric_cols()
        # Only scale non-one-hot numeric columns or all numeric feature columns consistently
        if len(numeric_cols) > 0:
            scaler = StandardScaler()
            self.df[numeric_cols] = scaler.fit_transform(self.df[numeric_cols])
            self.scaler = scaler
            self.scaled_cols = list(numeric_cols)
        return self.df

    def normalize(self) -> pd.DataFrame:
        """Apply min-max normalization to numeric feature columns (excluding target)."""
        numeric_cols = self._get_numeric_cols()
        if len(numeric_cols) > 0:
            scaler = MinMaxScaler()
            self.df[numeric_cols] = scaler.fit_transform(self.df[numeric_cols])
            self.scaler = scaler
            self.scaled_cols = list(numeric_cols)
        return self.df

    def apply_cleaning_pipeline(self, operations: Dict[str, bool]) -> pd.DataFrame:
        """Apply multiple cleaning operations in sequence."""
        self.operations = dict(operations or {})

        if self.operations.get("drop_duplicates"):
            self.drop_duplicates()

        if self.operations.get("drop_missing_values"):
            self.drop_missing_values()

        if self.operations.get("fill_numeric_mean"):
            self.fill_numeric_mean()

        if self.operations.get("fill_numeric_median"):
            self.fill_numeric_median()

        if self.operations.get("fill_categorical_mode"):
            self.fill_categorical_mode()

        if self.operations.get("one_hot_encode"):
            self.one_hot_encode()

        if self.operations.get("standard_scale"):
            self.standard_scale()
        elif self.operations.get("normalize"):
            self.normalize()

        # Ensure target rows without value are dropped cleanly if any remain
        if self.target_col and self.target_col in self.df.columns:
            self.df = self.df.dropna(subset=[self.target_col])

        self.feature_cols_after = self._feature_columns()
        return self.df

    def transform_input(self, input_df: pd.DataFrame) -> pd.DataFrame:
        """Transform raw prediction inputs using the fitted preprocessing pipeline."""
        df = input_df.copy()

        # Fill missing values using stored training statistics
        for col, val in self.fill_values.items():
            if col in df.columns:
                df[col] = df[col].fillna(val)

        # Apply same one-hot encoding alignment
        if self.encoded_categorical_cols:
            cols_present = [c for c in self.encoded_categorical_cols if c in df.columns]
            if cols_present:
                df = pd.get_dummies(df, columns=cols_present, drop_first=False, dtype=int)

        # Align columns to exact training feature schema
        if self.feature_cols_after:
            for col in self.feature_cols_after:
                if col not in df.columns:
                    df[col] = 0
            df = df[self.feature_cols_after]

        # Ensure numeric types where possible
        for col in df.columns:
            try:
                df[col] = pd.to_numeric(df[col])
            except (ValueError, TypeError):
                pass

        # Apply fitted scaler if any
        if self.scaler is not None and self.scaled_cols:
            present_scaled = [c for c in self.scaled_cols if c in df.columns]
            if len(present_scaled) == len(self.scaled_cols):
                df[self.scaled_cols] = self.scaler.transform(df[self.scaled_cols])

        return df

    def get_cleaned_data(self) -> pd.DataFrame:
        """Return cleaned DataFrame."""
        return self.df
