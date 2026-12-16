import pandas as pd
from typing import Dict, Any, Union, IO, Optional


class DatasetLoader:
    """Handles CSV/TSV/Excel dataset loading with robust encoding and delimiter fallbacks."""

    @staticmethod
    def _seek_start(file_obj: Union[str, IO[bytes]]):
        if hasattr(file_obj, "seek"):
            try:
                file_obj.seek(0)
            except Exception:
                pass

    @staticmethod
    def load_csv(file_obj: Union[str, IO[bytes]], filename: Optional[str] = None) -> pd.DataFrame:
        """Load dataset file (CSV, TSV, or XLSX) and return DataFrame."""
        try:
            lower_name = (filename or "").lower()
            if lower_name.endswith((".xlsx", ".xls")):
                DatasetLoader._seek_start(file_obj)
                try:
                    df = pd.read_excel(file_obj)
                except ImportError:
                    raise ValueError(
                        "Excel support requires 'openpyxl'. Please upload a .csv file or install openpyxl."
                    )
            else:
                sep = "\t" if lower_name.endswith(".tsv") else ","
                df = None
                last_err: Optional[Exception] = None

                # Try standard encodings first
                for enc in ("utf-8", "utf-8-sig", "cp1252", "latin-1"):
                    DatasetLoader._seek_start(file_obj)
                    try:
                        df = pd.read_csv(file_obj, sep=sep, encoding=enc)
                        break
                    except UnicodeDecodeError as ue:
                        last_err = ue
                        continue
                    except Exception as pe:
                        # Retry with Python delimiter sniffer (handles ';' or irregular quoting)
                        DatasetLoader._seek_start(file_obj)
                        try:
                            df = pd.read_csv(file_obj, sep=None, engine="python", encoding=enc)
                            break
                        except Exception:
                            last_err = pe
                            continue

                if df is None:
                    raise last_err or ValueError("Unable to parse CSV file")

                # If comma read yielded only 1 column, check if ';' delimiter works better
                if sep == "," and len(df.columns) == 1:
                    DatasetLoader._seek_start(file_obj)
                    try:
                        sniffed = pd.read_csv(file_obj, sep=None, engine="python", encoding="utf-8-sig")
                        if len(sniffed.columns) > 1:
                            df = sniffed
                    except Exception:
                        pass

            if df.empty:
                raise ValueError("Dataset is empty")
            return df
        except Exception as e:
            raise Exception(f"Error loading dataset: {str(e)}")

    @staticmethod
    def get_dataset_info(df: pd.DataFrame) -> Dict[str, Any]:
        """Get basic dataset information."""
        return {
            "rows": len(df),
            "columns": len(df.columns),
            "column_names": df.columns.tolist(),
            "data_types": df.dtypes.astype(str).to_dict(),
            "memory_usage_mb": float(df.memory_usage(deep=True).sum() / 1024**2),
        }

    @staticmethod
    def get_preview(df: pd.DataFrame, n_rows: int = 10) -> Any:
        """Get first n rows as list of records."""
        return df.head(n_rows).to_dict(orient="records")
