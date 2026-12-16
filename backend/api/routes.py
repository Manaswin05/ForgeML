from fastapi import APIRouter, UploadFile, File, HTTPException, Query
from fastapi.responses import FileResponse
import gzip
import pickle
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any
import logging
import io
import requests
import math

from api.schemas import (
    TrainingRequest,
    PredictionRequest,
    AnalysisRequest,
    DatasetLoadRequest,
)
from config import MODELS_DIR

logger = logging.getLogger(__name__)


def clean_nans(obj):
    """Recursively replace NaN and Infinity with None to make JSON serializable."""
    if isinstance(obj, dict):
        return {k: clean_nans(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [clean_nans(i) for i in obj]
    elif isinstance(obj, float):
        if math.isnan(obj) or math.isinf(obj):
            return None
        return obj
    return obj


router = APIRouter(prefix="/api", tags=["ForgeML API"])

# Global storage for current session
current_session: Dict[str, Any] = {
    "df": None,
    "filename": None,
    "model": None,
    "model_type": None,
    "model_name": None,
    "task_type": None,
    "feature_cols": None,
    "original_feature_cols": None,
    "target_col": None,
    "preprocessing_pipeline": None,
    "X_test": None,
    "y_test": None,
    "class_labels": None,
    "experiments": [],
}


def _reset_model_state(clear_experiments: bool = True):
    for key in (
        "model",
        "model_type",
        "model_name",
        "task_type",
        "feature_cols",
        "original_feature_cols",
        "target_col",
        "preprocessing_pipeline",
        "X_test",
        "y_test",
        "class_labels",
    ):
        current_session[key] = None
    if clear_experiments:
        current_session["experiments"] = []


def _load_model_bytes(raw_bytes: bytes):
    """Load a model serialized via gzipped pickle, plain pickle, or joblib."""
    try:
        with gzip.GzipFile(fileobj=io.BytesIO(raw_bytes), mode="rb") as gz:
            return pickle.load(gz)
    except Exception:
        pass
    try:
        return pickle.loads(raw_bytes)
    except Exception:
        pass
    import joblib
    return joblib.load(io.BytesIO(raw_bytes))


@router.get("/status")
async def get_status():
    """Get current session status."""
    try:
        df = current_session["df"]
        has_data = df is not None
        has_model = current_session["model"] is not None

        return {
            "status": "ready",
            "has_data": has_data,
            "has_model": has_model,
            "data_rows": len(df) if has_data else 0,
            "data_columns": len(df.columns) if has_data else 0,
            "dataset_name": current_session.get("filename"),
            "model_type": current_session.get("model_type"),
            "model_name": current_session.get("model_name"),
            "task_type": current_session.get("task_type"),
            "target_col": current_session.get("target_col"),
            "feature_cols": current_session.get("feature_cols") or [],
            "original_feature_cols": current_session.get("original_feature_cols") or [],
            "experiments_count": len(current_session.get("experiments") or []),
        }
    except Exception as e:
        logger.error(f"Error getting status: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/reset")
def reset_session():
    """Reset the current session data."""
    try:
        current_session["df"] = None
        current_session["filename"] = None
        _reset_model_state(clear_experiments=True)
        return {"status": "success", "message": "Session reset successfully"}
    except Exception as e:
        logger.error(f"Error resetting session: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/upload")
async def upload_dataset(file: UploadFile = File(...)):
    """Upload and load CSV/TSV/Excel dataset."""
    try:
        logger.info(f"Uploading file: {file.filename}")
        filename = file.filename or "dataset.csv"

        if not filename.lower().endswith((".csv", ".tsv", ".xlsx", ".xls")):
            raise HTTPException(status_code=400, detail="Only CSV, TSV, and Excel (.xlsx) files are supported")

        content = await file.read()
        file_obj = io.BytesIO(content)

        from core.loader import DatasetLoader
        df = DatasetLoader.load_csv(file_obj, filename=filename)
        current_session["df"] = df
        current_session["filename"] = filename
        _reset_model_state(clear_experiments=True)

        info = DatasetLoader.get_dataset_info(df)
        preview = DatasetLoader.get_preview(df, n_rows=25)

        logger.info(f"Dataset loaded successfully: {info['rows']} rows, {info['columns']} columns")

        return clean_nans({
            "status": "success",
            "filename": filename,
            "info": info,
            "preview": preview,
        })
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error uploading dataset: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/preview")
def get_dataset_preview(limit: int = Query(25, ge=1, le=200)):
    """Get current dataset info and preview rows."""
    try:
        if current_session["df"] is None:
            raise HTTPException(status_code=404, detail="No dataset loaded")

        from core.loader import DatasetLoader
        df = current_session["df"]
        info = DatasetLoader.get_dataset_info(df)
        preview = DatasetLoader.get_preview(df, n_rows=limit)

        return clean_nans({
            "status": "success",
            "filename": current_session.get("filename") or "active_dataset.csv",
            "info": info,
            "preview": preview,
        })
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/profile")
def get_dataset_profile():
    """Get complete dataset profile."""
    try:
        if current_session["df"] is None:
            raise ValueError("No dataset loaded")

        from core.profiler import DatasetProfiler
        profile = DatasetProfiler.get_full_profile(current_session["df"])
        return clean_nans(profile)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/algorithms")
def get_algorithms():
    """Get supported ML algorithms and their hyperparameter specifications."""
    from core.trainer import ModelTrainer
    return {
        "status": "success",
        "algorithms": ModelTrainer.get_algorithms_schema(),
    }


@router.get("/experiments")
def get_experiments():
    """Get training runs recorded in the current session."""
    return {
        "status": "success",
        "experiments": list(reversed(current_session.get("experiments") or [])),
    }


@router.post("/train")
def train_model(request: TrainingRequest):
    """Train a model."""
    try:
        if current_session["df"] is None:
            raise ValueError("No dataset loaded")

        df = current_session["df"].copy()

        if request.target_column not in df.columns:
            raise ValueError(f"Target column '{request.target_column}' not found")

        for col in request.feature_columns:
            if col not in df.columns:
                raise ValueError(f"Feature column '{col}' not found")

        if request.target_column in request.feature_columns:
            raise ValueError("Target cannot be in feature columns")

        if len(request.feature_columns) == 0:
            raise ValueError("At least one feature column required")

        selected_cols = request.feature_columns + [request.target_column]
        df = df[selected_cols].copy()

        t_start = time.perf_counter()

        from core.cleaner import DataCleaner
        from core.trainer import ModelTrainer
        from core.evaluator import ModelEvaluator

        # Apply cleaning safely without encoding/scaling the target column
        cleaner = DataCleaner(df, target_col=request.target_column)
        df = cleaner.apply_cleaning_pipeline(request.cleaning_operations)

        new_feature_cols = [c for c in df.columns if c != request.target_column]
        if len(new_feature_cols) == 0:
            raise ValueError("No feature columns remained after preprocessing")

        trainer = ModelTrainer(
            df,
            request.target_column,
            new_feature_cols,
            test_size=request.test_size,
            task_type=request.task_type,
        )
        trainer.train(request.model_type, **request.hyperparameters)

        X_test, y_test = trainer.get_test_data()
        model = trainer.get_model()
        metrics = ModelEvaluator.evaluate(model, X_test, y_test, trainer.task_type)
        class_labels = (
            ModelEvaluator.get_class_labels(model, y_test)
            if trainer.task_type == "classification"
            else []
        )

        duration_ms = round((time.perf_counter() - t_start) * 1000, 1)

        # Store in session
        current_session["model"] = model
        current_session["model_type"] = request.model_type
        current_session["model_name"] = request.model_name or request.model_type
        current_session["task_type"] = trainer.task_type
        current_session["feature_cols"] = new_feature_cols
        current_session["original_feature_cols"] = list(request.feature_columns)
        current_session["target_col"] = request.target_column
        current_session["preprocessing_pipeline"] = cleaner
        current_session["X_test"] = X_test
        current_session["y_test"] = y_test
        current_session["class_labels"] = class_labels

        exp_record = {
            "id": len(current_session["experiments"]) + 1,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "model_name": current_session["model_name"],
            "model_type": request.model_type,
            "task_type": trainer.task_type,
            "target_column": request.target_column,
            "feature_count": len(request.feature_columns),
            "encoded_feature_count": len(new_feature_cols),
            "test_size": request.test_size,
            "train_set_size": len(trainer.X_train),
            "test_set_size": len(trainer.X_test),
            "metrics": clean_nans(metrics),
            "class_labels": class_labels,
            "hyperparameters": request.hyperparameters,
            "cleaning_operations": request.cleaning_operations,
            "duration_ms": duration_ms,
        }
        current_session["experiments"].append(exp_record)

        return clean_nans({
            "status": "success",
            "task_type": trainer.task_type,
            "model_type": request.model_type,
            "model_name": current_session["model_name"],
            "target_column": request.target_column,
            "feature_columns": new_feature_cols,
            "original_feature_columns": request.feature_columns,
            "metrics": metrics,
            "class_labels": class_labels,
            "train_set_size": len(trainer.X_train),
            "test_set_size": len(trainer.X_test),
            "training_time_ms": duration_ms,
        })
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/sample_row")
def get_sample_row():
    """Return a sample row for quick prediction testing."""
    df = current_session.get("df")
    if df is None or df.empty:
        return {"status": "empty", "row": None}

    orig_cols = current_session.get("original_feature_cols") or current_session.get("feature_cols")
    if orig_cols:
        cols = [c for c in orig_cols if c in df.columns]
    else:
        target_col = current_session.get("target_col")
        cols = [c for c in df.columns if c != target_col]

    if not cols:
        return {"status": "empty", "row": None}

    sample = df[cols].dropna().head(1)
    if sample.empty:
        sample = df[cols].head(1)

    record = sample.iloc[0].to_dict()
    return clean_nans({"status": "success", "row": record})


@router.post("/predict")
def predict(request: PredictionRequest):
    """Make prediction using trained or loaded model."""
    try:
        if current_session["model"] is None:
            raise ValueError("No trained model available")

        import pandas as pd
        input_df = pd.DataFrame([request.data])
        model = current_session["model"]
        cleaner = current_session.get("preprocessing_pipeline")
        orig_cols = current_session.get("original_feature_cols")
        feature_cols = current_session.get("feature_cols")

        if cleaner is not None and orig_cols:
            # Check if raw/original columns were submitted
            if any(c in input_df.columns for c in orig_cols):
                for col in orig_cols:
                    if col not in input_df.columns:
                        input_df[col] = None
                input_df = input_df[orig_cols]
                input_df = cleaner.transform_input(input_df)
            elif feature_cols:
                for col in feature_cols:
                    if col not in input_df.columns:
                        input_df[col] = 0
                input_df = input_df[feature_cols]
        elif feature_cols:
            for col in feature_cols:
                if col not in input_df.columns:
                    input_df[col] = 0
            input_df = input_df[feature_cols]

        prediction = model.predict(input_df)[0]

        confidence = None
        probabilities = None
        if hasattr(model, "predict_proba"):
            proba = model.predict_proba(input_df)[0]
            confidence = float(max(proba))
            if hasattr(model, "classes_"):
                probabilities = {
                    str(cls): float(p)
                    for cls, p in zip(model.classes_, proba)
                }

        if hasattr(prediction, "item"):
            prediction = prediction.item()

        return clean_nans({
            "status": "200 OK",
            "prediction": float(prediction) if isinstance(prediction, (int, float)) else str(prediction),
            "confidence": confidence,
            "probabilities": probabilities,
        })
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/models")
def list_saved_models():
    """List saved .pkl models and their metadata from MODELS_DIR."""
    models = []
    if MODELS_DIR.exists():
        for p in sorted(MODELS_DIR.glob("*.pkl"), key=lambda x: x.stat().st_mtime, reverse=True):
            meta: Dict[str, Any] = {}
            meta_candidates = [
                MODELS_DIR / f"{p.name}.metadata.json",
                p.with_suffix(".pkl.metadata.json"),
            ]
            for mp in meta_candidates:
                if mp.exists():
                    try:
                        with open(mp, "r") as f:
                            meta = json.load(f)
                        break
                    except Exception:
                        pass

            models.append({
                "filename": p.name,
                "size_kb": round(p.stat().st_size / 1024, 2),
                "model_type": meta.get("model_type"),
                "task_type": meta.get("task_type"),
                "feature_columns": meta.get("feature_columns") or [],
                "target_column": meta.get("target_column"),
                "custom_name": meta.get("custom_name") or p.stem,
            })
    return {"status": "success", "models": models}


@router.post("/models/load/{filename}")
def load_saved_model(filename: str):
    """Load an existing saved .pkl model from MODELS_DIR into the active session."""
    try:
        safe_name = Path(filename).name
        filepath = MODELS_DIR / safe_name
        if not filepath.exists() or not safe_name.endswith(".pkl"):
            raise HTTPException(status_code=404, detail=f"Model '{safe_name}' not found")

        from core.exporter import ModelExporter
        model = ModelExporter.load_model(str(filepath))
        current_session["model"] = model
        current_session["model_name"] = safe_name
        current_session["preprocessing_pipeline"] = None
        current_session["original_feature_cols"] = None

        metadata: Dict[str, Any] = {}
        meta_path = MODELS_DIR / f"{safe_name}.metadata.json"
        if meta_path.exists():
            with open(meta_path, "r") as f:
                metadata = json.load(f)

        current_session["task_type"] = metadata.get("task_type")
        current_session["feature_cols"] = metadata.get("feature_columns")
        current_session["target_col"] = metadata.get("target_column")
        current_session["model_type"] = metadata.get("model_type") or type(model).__name__

        return {
            "status": "success",
            "message": f"Loaded {safe_name}",
            "model_name": safe_name,
            "model_type": current_session["model_type"],
            "task_type": current_session["task_type"],
            "feature_columns": current_session["feature_cols"] or [],
            "target_column": current_session["target_col"],
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/upload_model")
async def upload_model(file: UploadFile = File(...)):
    """Upload a trained model (.pkl)."""
    try:
        filename = file.filename or "uploaded_model.pkl"
        if not filename.endswith(".pkl"):
            raise HTTPException(status_code=400, detail="Only .pkl files are supported")

        content = await file.read()
        model = _load_model_bytes(content)

        current_session["model"] = model
        current_session["model_name"] = filename
        current_session["preprocessing_pipeline"] = None
        current_session["original_feature_cols"] = None

        metadata: Dict[str, Any] = {}
        metadata_path = MODELS_DIR / f"{Path(filename).name}.metadata.json"
        if metadata_path.exists():
            with open(metadata_path, "r") as f:
                metadata = json.load(f)

        feature_cols = metadata.get("feature_columns")
        if not feature_cols and hasattr(model, "feature_names_in_"):
            feature_cols = [str(c) for c in model.feature_names_in_]

        current_session["task_type"] = metadata.get("task_type")
        current_session["feature_cols"] = feature_cols
        current_session["target_col"] = metadata.get("target_column")
        current_session["model_type"] = metadata.get("model_type") or type(model).__name__

        return {
            "status": "success",
            "message": "Model loaded successfully",
            "model_name": filename,
            "model_type": current_session["model_type"],
            "task_type": current_session["task_type"],
            "feature_columns": feature_cols or [],
            "target_column": current_session["target_col"],
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to load model: {str(e)}")


@router.post("/export")
def export_model():
    """Export trained model in pickle format."""
    try:
        if current_session["model"] is None:
            raise ValueError("No trained model available")

        model = current_session["model"]

        if current_session.get("model_name"):
            raw_name = str(current_session["model_name"]).replace(".pkl", "")
            custom_name = "".join(c for c in raw_name if c.isalnum() or c in "_-")
            filename = f"{custom_name or 'forgeml_model'}.pkl"
        else:
            filename = f"forgeml_model_{current_session['model_type']}.pkl"

        filepath = MODELS_DIR / filename

        from core.exporter import ModelExporter
        ModelExporter.save_model(model, str(filepath), compress=True)

        metadata = {
            "model_type": current_session["model_type"],
            "task_type": current_session["task_type"],
            "feature_columns": current_session["feature_cols"],
            "target_column": current_session["target_col"],
            "custom_name": current_session.get("model_name", ""),
            "export_format": "pickle",
            "compressed": True,
        }
        metadata_path = str(filepath).replace(".pkl", ".pkl.metadata.json")
        ModelExporter.save_metadata(metadata, metadata_path)

        return {
            "status": "success",
            "filepath": str(filepath),
            "filename": filename,
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/download/{filename}")
def download_model(filename: str):
    """Download exported model file."""
    try:
        safe_name = Path(filename).name
        filepath = MODELS_DIR / safe_name
        if not filepath.exists():
            raise ValueError("Model file not found")

        return FileResponse(filepath, filename=safe_name)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/model-metadata/{filename}")
def get_model_metadata(filename: str):
    """Get model metadata."""
    try:
        safe_name = Path(filename).name
        metadata_path = MODELS_DIR / f"{safe_name}.metadata.json"
        if not metadata_path.exists():
            raise ValueError(f"Metadata not found for {safe_name}")

        with open(metadata_path, "r") as f:
            metadata = json.load(f)

        return metadata
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/analysis")
def generate_analysis(request: AnalysisRequest):
    """Generate dataset analysis including plots and model comparisons."""
    try:
        if current_session["df"] is None:
            raise ValueError("No dataset loaded")

        df = current_session["df"].copy()

        if not request.feature_columns:
            raise ValueError("Feature columns list cannot be empty")

        if request.target_column in request.feature_columns:
            raise ValueError("Target column cannot be included in feature columns")

        if request.target_column not in df.columns:
            raise ValueError(f"Target column '{request.target_column}' not found")

        for col in request.feature_columns:
            if col not in df.columns:
                raise ValueError(f"Feature column '{col}' not found")

        from core.analyzer import DatasetAnalyzer
        from core.profiler import DatasetProfiler
        corr_matrix = DatasetAnalyzer.get_correlation_matrix(df, request.feature_columns + [request.target_column])
        boxplots = DatasetAnalyzer.get_boxplots(df, request.feature_columns, request.target_column)
        model_comparisons = DatasetAnalyzer.compare_models(df, request.feature_columns, request.target_column)
        profile_summary = DatasetProfiler.get_full_profile(df[request.feature_columns + [request.target_column]])

        return clean_nans({
            "status": "success",
            "correlation_matrix": corr_matrix,
            "pairplot": None,
            "boxplots": boxplots,
            "model_comparisons": model_comparisons,
            "data_description": profile_summary,
        })
    except Exception as e:
        logger.error(f"Error in analysis: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/search_datasets")
def search_datasets(query: str = ""):
    """Search for CSV datasets on OpenML, curated GitHub sources, and external platforms."""
    from urllib.parse import quote, quote_plus

    clean_query = query.strip()
    results = []

    try:
        fallbacks = get_fallback_datasets(clean_query).get("results", [])
        results.extend(fallbacks)
    except Exception as e:
        logger.error(f"Error getting fallbacks: {e}")

    seen_keys = {(d["name"].lower(), d["repository"].lower()) for d in results}

    if clean_query:
        try:
            url = f"https://www.openml.org/api/v1/json/data/list/data_name/{quote(clean_query)}"
            response = requests.get(url, timeout=8)

            if response.status_code == 200:
                data = response.json()
                datasets = data.get("data", {}).get("dataset", [])

                added = 0
                for item in datasets:
                    file_id = item.get("file_id")
                    if not file_id:
                        continue

                    name = f"{item.get('name')}.csv"
                    repo = "OpenML"
                    key = (name.lower(), repo.lower())

                    if key in seen_keys:
                        continue
                    seen_keys.add(key)

                    raw_url = f"https://www.openml.org/data/get_csv/{file_id}"
                    html_url = f"https://www.openml.org/d/{item.get('did')}"

                    results.append({
                        "name": name,
                        "repository": repo,
                        "url": raw_url,
                        "source": "OpenML Public Datasets",
                        "html_url": html_url,
                    })

                    added += 1
                    if added >= 20:
                        break
        except Exception as e:
            logger.error(f"Error in OpenML search: {e}")

        encoded_q = quote_plus(clean_query)
        results.extend([
            {
                "name": f"Search Kaggle for '{clean_query}'",
                "repository": "kaggle.com",
                "url": "",
                "source": "Kaggle",
                "html_url": f"https://www.kaggle.com/search?q={encoded_q}+in%3Adatasets",
                "is_external": True,
            },
            {
                "name": f"Search Google Dataset Search for '{clean_query}'",
                "repository": "datasetsearch.research.google.com",
                "url": "",
                "source": "Google Dataset Search",
                "html_url": f"https://datasetsearch.research.google.com/search?query={encoded_q}",
                "is_external": True,
            },
            {
                "name": f"Search Hugging Face Datasets for '{clean_query}'",
                "repository": "huggingface.co",
                "url": "",
                "source": "Hugging Face",
                "html_url": f"https://huggingface.co/datasets?search={encoded_q}",
                "is_external": True,
            },
            {
                "name": f"Search GitHub for '{clean_query}'",
                "repository": "github.com",
                "url": "",
                "source": "GitHub Repositories",
                "html_url": f"https://github.com/search?q={encoded_q}+dataset&type=repositories",
                "is_external": True,
            },
        ])

    return {"status": "success", "results": results}


def get_fallback_datasets(query: str):
    """Return some curated fallback datasets."""
    query = query.lower()
    all_fallbacks = [
        {
            "name": "titanic.csv",
            "repository": "datasciencedojo/datasets",
            "url": "https://raw.githubusercontent.com/datasciencedojo/datasets/master/titanic.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/datasciencedojo/datasets/blob/master/titanic.csv",
        },
        {
            "name": "iris.csv",
            "repository": "mwaskom/seaborn-data",
            "url": "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/iris.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/mwaskom/seaborn-data/blob/master/iris.csv",
        },
        {
            "name": "weather_data.csv",
            "repository": "alanjones2/dataviz",
            "url": "https://raw.githubusercontent.com/alanjones2/dataviz/master/london2018.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/alanjones2/dataviz/blob/master/london2018.csv",
        },
        {
            "name": "housing.csv",
            "repository": "ageron/handson-ml",
            "url": "https://raw.githubusercontent.com/ageron/handson-ml/master/datasets/housing/housing.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/ageron/handson-ml/blob/master/datasets/housing/housing.csv",
        },
        {
            "name": "tips.csv",
            "repository": "mwaskom/seaborn-data",
            "url": "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/tips.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/mwaskom/seaborn-data/blob/master/tips.csv",
        },
        {
            "name": "penguins.csv",
            "repository": "mwaskom/seaborn-data",
            "url": "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/penguins.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/mwaskom/seaborn-data/blob/master/penguins.csv",
        },
        {
            "name": "diamonds.csv",
            "repository": "mwaskom/seaborn-data",
            "url": "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/diamonds.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/mwaskom/seaborn-data/blob/master/diamonds.csv",
        },
        {
            "name": "breast_cancer.csv",
            "repository": "jbrownlee/Datasets",
            "url": "https://raw.githubusercontent.com/jbrownlee/Datasets/master/breast-cancer.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/jbrownlee/Datasets/blob/master/breast-cancer.csv",
        },
        {
            "name": "customer_churn.csv",
            "repository": "IBM/telco-customer-churn",
            "url": "https://raw.githubusercontent.com/IBM/telco-customer-churn-on-icp4d/master/data/Telco-Customer-Churn.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/IBM/telco-customer-churn-on-icp4d/blob/master/data/Telco-Customer-Churn.csv",
        },
        {
            "name": "finance_loan.csv",
            "repository": "Jovian",
            "url": "https://raw.githubusercontent.com/JovianML/opendatasets/master/data/loans.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/JovianML/opendatasets/blob/master/data/loans.csv",
        },
        {
            "name": "pima-indians-diabetes.csv",
            "repository": "jbrownlee/Datasets",
            "url": "https://raw.githubusercontent.com/jbrownlee/Datasets/master/pima-indians-diabetes.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/jbrownlee/Datasets/blob/master/pima-indians-diabetes.csv",
        },
        {
            "name": "airline-passengers.csv",
            "repository": "jbrownlee/Datasets",
            "url": "https://raw.githubusercontent.com/jbrownlee/Datasets/master/airline-passengers.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/jbrownlee/Datasets/blob/master/airline-passengers.csv",
        },
        {
            "name": "mtcars.csv",
            "repository": "vincentarelbundock/Rdatasets",
            "url": "https://raw.githubusercontent.com/vincentarelbundock/Rdatasets/master/csv/datasets/mtcars.csv",
            "source": "GitHub (Curated)",
            "html_url": "https://github.com/vincentarelbundock/Rdatasets/blob/master/csv/datasets/mtcars.csv",
        },
    ]

    if query:
        results = []
        for d in all_fallbacks:
            if (
                query in d["name"].lower()
                or query in d["repository"].lower()
                or (query == "cancer" and "cancer" in d["name"].lower())
                or (query == "customer" and "customer" in d["name"].lower())
                or (query == "finance" and "loan" in d["name"].lower())
            ):
                results.append(d)
    else:
        results = all_fallbacks

    return {"status": "success", "results": results}


@router.post("/load_dataset_url")
async def load_dataset_url(request: DatasetLoadRequest):
    """Download and load CSV dataset from URL."""
    try:
        logger.info(f"Downloading dataset from URL: {request.url}")

        response = requests.get(request.url, timeout=20)
        if response.status_code != 200:
            raise ValueError(f"Failed to fetch dataset: HTTP {response.status_code}")

        content = response.content
        file_obj = io.BytesIO(content)
        derived_name = request.name or request.url.split("?")[0].rstrip("/").split("/")[-1] or "remote_dataset.csv"

        from core.loader import DatasetLoader
        df = DatasetLoader.load_csv(file_obj, filename=derived_name)
        current_session["df"] = df
        current_session["filename"] = derived_name
        _reset_model_state(clear_experiments=True)

        info = DatasetLoader.get_dataset_info(df)
        preview = DatasetLoader.get_preview(df, n_rows=25)

        logger.info(f"Dataset loaded successfully from URL: {info['rows']} rows, {info['columns']} columns")

        return clean_nans({
            "status": "success",
            "filename": derived_name,
            "info": info,
            "preview": preview,
        })
    except Exception as e:
        logger.error(f"Error downloading dataset: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/health")
def health_check():
    """Health check endpoint."""
    return {"status": "ok"}
