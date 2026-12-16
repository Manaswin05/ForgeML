import pandas as pd
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from typing import Dict, Any, List


class ModelEvaluator:
    """Evaluates model performance."""

    @staticmethod
    def evaluate_classification(model, X_test: pd.DataFrame, y_test: pd.Series) -> Dict[str, Any]:
        """Evaluate classification model."""
        y_pred = model.predict(X_test)

        # Handle binary vs multi-class
        unique_classes = np.unique(y_test)
        average = "binary" if len(unique_classes) == 2 else "weighted"
        pos_label = unique_classes[1] if len(unique_classes) == 2 and unique_classes.dtype.kind in ("O", "U", "S") else 1

        # If binary with non-standard numeric/string labels, fallback gracefully
        try:
            precision = float(precision_score(y_test, y_pred, average=average, pos_label=pos_label, zero_division=0))
            recall = float(recall_score(y_test, y_pred, average=average, pos_label=pos_label, zero_division=0))
            f1 = float(f1_score(y_test, y_pred, average=average, pos_label=pos_label, zero_division=0))
        except Exception:
            precision = float(precision_score(y_test, y_pred, average="weighted", zero_division=0))
            recall = float(recall_score(y_test, y_pred, average="weighted", zero_division=0))
            f1 = float(f1_score(y_test, y_pred, average="weighted", zero_division=0))

        labels = sorted(list(set(y_test.tolist()) | set(y_pred.tolist())), key=lambda x: str(x))
        cm = confusion_matrix(y_test, y_pred, labels=labels)

        return {
            "accuracy": float(accuracy_score(y_test, y_pred)),
            "precision": precision,
            "recall": recall,
            "f1_score": f1,
            "confusion_matrix": cm.tolist(),
        }

    @staticmethod
    def get_class_labels(model, y_test: pd.Series) -> List[str]:
        """Extract ordered class labels for confusion matrix display."""
        if hasattr(model, "classes_"):
            return [str(c) for c in sorted(model.classes_.tolist(), key=lambda x: str(x))]
        return [str(c) for c in sorted(y_test.unique().tolist(), key=lambda x: str(x))]

    @staticmethod
    def evaluate_regression(model, X_test: pd.DataFrame, y_test: pd.Series) -> Dict[str, Any]:
        """Evaluate regression model."""
        y_pred = model.predict(X_test)

        mae = mean_absolute_error(y_test, y_pred)
        mse = mean_squared_error(y_test, y_pred)
        rmse = np.sqrt(mse)
        r2 = r2_score(y_test, y_pred)

        return {
            "mae": float(mae),
            "mse": float(mse),
            "rmse": float(rmse),
            "r2_score": float(r2),
        }

    @staticmethod
    def evaluate(model, X_test: pd.DataFrame, y_test: pd.Series, task_type: str) -> Dict[str, Any]:
        """Unified evaluation function."""
        if task_type == "classification":
            return ModelEvaluator.evaluate_classification(model, X_test, y_test)
        return ModelEvaluator.evaluate_regression(model, X_test, y_test)
