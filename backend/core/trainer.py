import pandas as pd
import numpy as np
from sklearn.ensemble import (
    RandomForestClassifier,
    RandomForestRegressor,
    GradientBoostingClassifier,
    GradientBoostingRegressor,
)
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.naive_bayes import GaussianNB
from sklearn.linear_model import LogisticRegression, LinearRegression, Ridge, Lasso
from sklearn.svm import SVC, SVR
from sklearn.model_selection import train_test_split
from typing import Dict, Any, Tuple, Optional
from config import RANDOM_STATE, TEST_SIZE


class ModelTrainer:
    """Handles model training with multiple algorithm support."""

    CLASSIFICATION_MODELS = {
        "random_forest": RandomForestClassifier,
        "gradient_boosting": GradientBoostingClassifier,
        "logistic_regression": LogisticRegression,
        "svm": SVC,
        "knn": KNeighborsClassifier,
        "naive_bayes": GaussianNB,
    }

    REGRESSION_MODELS = {
        "random_forest": RandomForestRegressor,
        "gradient_boosting": GradientBoostingRegressor,
        "linear_regression": LinearRegression,
        "ridge_regression": Ridge,
        "lasso_regression": Lasso,
        "svr": SVR,
        "knn": KNeighborsRegressor,
    }

    ALGORITHM_SCHEMA = {
        "classification": [
            {
                "id": "random_forest",
                "label": "Random Forest",
                "description": "Ensemble of decision trees; robust on tabular datasets.",
                "hyperparameters": [
                    {"name": "n_estimators", "label": "n_estimators", "type": "int", "default": 100, "min": 10, "max": 500, "step": 10},
                    {"name": "max_depth", "label": "max_depth", "type": "int_nullable", "default": 10, "min": 1, "max": 50, "step": 1},
                    {"name": "min_samples_split", "label": "min_samples_split", "type": "int", "default": 2, "min": 2, "max": 20, "step": 1},
                ],
            },
            {
                "id": "gradient_boosting",
                "label": "Gradient Boosting",
                "description": "Sequential boosted trees with strong predictive accuracy.",
                "hyperparameters": [
                    {"name": "n_estimators", "label": "n_estimators", "type": "int", "default": 100, "min": 10, "max": 500, "step": 10},
                    {"name": "learning_rate", "label": "learning_rate", "type": "float", "default": 0.1, "min": 0.01, "max": 1.0, "step": 0.01},
                    {"name": "max_depth", "label": "max_depth", "type": "int", "default": 3, "min": 1, "max": 15, "step": 1},
                ],
            },
            {
                "id": "logistic_regression",
                "label": "Logistic Regression",
                "description": "Fast, interpretable linear baseline for classification.",
                "hyperparameters": [
                    {"name": "C", "label": "C (Inverse Reg.)", "type": "float", "default": 1.0, "min": 0.01, "max": 20.0, "step": 0.1},
                    {"name": "max_iter", "label": "max_iter", "type": "int", "default": 1000, "min": 100, "max": 5000, "step": 100},
                ],
            },
            {
                "id": "svm",
                "label": "Support Vector Machine",
                "description": "Margin-based classifier effective in scaled feature spaces.",
                "hyperparameters": [
                    {"name": "C", "label": "C (Regularization)", "type": "float", "default": 1.0, "min": 0.01, "max": 20.0, "step": 0.1},
                    {"name": "kernel", "label": "kernel", "type": "select", "default": "rbf", "options": ["rbf", "linear", "poly"]},
                ],
            },
            {
                "id": "knn",
                "label": "K-Nearest Neighbors",
                "description": "Instance-based classifier using neighborhood voting.",
                "hyperparameters": [
                    {"name": "n_neighbors", "label": "n_neighbors", "type": "int", "default": 5, "min": 1, "max": 50, "step": 1},
                ],
            },
            {
                "id": "naive_bayes",
                "label": "Gaussian Naive Bayes",
                "description": "Lightweight probabilistic classifier with fast training.",
                "hyperparameters": [],
            },
        ],
        "regression": [
            {
                "id": "random_forest",
                "label": "Random Forest",
                "description": "Non-linear ensemble regressor resilient to outliers.",
                "hyperparameters": [
                    {"name": "n_estimators", "label": "n_estimators", "type": "int", "default": 100, "min": 10, "max": 500, "step": 10},
                    {"name": "max_depth", "label": "max_depth", "type": "int_nullable", "default": 10, "min": 1, "max": 50, "step": 1},
                ],
            },
            {
                "id": "gradient_boosting",
                "label": "Gradient Boosting",
                "description": "Boosted trees optimized for continuous target prediction.",
                "hyperparameters": [
                    {"name": "n_estimators", "label": "n_estimators", "type": "int", "default": 100, "min": 10, "max": 500, "step": 10},
                    {"name": "learning_rate", "label": "learning_rate", "type": "float", "default": 0.1, "min": 0.01, "max": 1.0, "step": 0.01},
                    {"name": "max_depth", "label": "max_depth", "type": "int", "default": 3, "min": 1, "max": 15, "step": 1},
                ],
            },
            {
                "id": "linear_regression",
                "label": "Linear Regression",
                "description": "Ordinary least squares baseline regressor.",
                "hyperparameters": [],
            },
            {
                "id": "ridge_regression",
                "label": "Ridge Regression",
                "description": "L2-regularized linear model to reduce overfitting.",
                "hyperparameters": [
                    {"name": "alpha", "label": "alpha", "type": "float", "default": 1.0, "min": 0.01, "max": 100.0, "step": 0.1},
                ],
            },
            {
                "id": "lasso_regression",
                "label": "Lasso Regression",
                "description": "L1-regularized linear model promoting feature sparsity.",
                "hyperparameters": [
                    {"name": "alpha", "label": "alpha", "type": "float", "default": 1.0, "min": 0.01, "max": 100.0, "step": 0.1},
                ],
            },
            {
                "id": "svr",
                "label": "Support Vector Regressor",
                "description": "Kernel-based regression; works best with feature scaling.",
                "hyperparameters": [
                    {"name": "C", "label": "C (Regularization)", "type": "float", "default": 1.0, "min": 0.01, "max": 20.0, "step": 0.1},
                    {"name": "kernel", "label": "kernel", "type": "select", "default": "rbf", "options": ["rbf", "linear", "poly"]},
                ],
            },
            {
                "id": "knn",
                "label": "K-Nearest Neighbors",
                "description": "Predicts target values by averaging nearest neighbors.",
                "hyperparameters": [
                    {"name": "n_neighbors", "label": "n_neighbors", "type": "int", "default": 5, "min": 1, "max": 50, "step": 1},
                ],
            },
        ],
    }

    @classmethod
    def get_algorithms_schema(cls) -> Dict[str, Any]:
        return cls.ALGORITHM_SCHEMA

    def __init__(
        self,
        df: pd.DataFrame,
        target_col: str,
        feature_cols: list,
        test_size: float = TEST_SIZE,
        task_type: Optional[str] = "auto",
    ):
        self.df = df
        self.target_col = target_col
        self.feature_cols = feature_cols
        self.test_size = test_size
        self.requested_task_type = task_type or "auto"
        self.X = None
        self.y = None
        self.X_train = None
        self.X_test = None
        self.y_train = None
        self.y_test = None
        self.model = None
        self.task_type = None
        self._prepare_data()

    def _prepare_data(self):
        """Prepare X and y for training."""
        if len(self.df) < 5:
            raise ValueError("Dataset has too few rows after cleaning (minimum 5 rows required)")

        self.X = self.df[self.feature_cols]
        self.y = self.df[self.target_col]

        # Validate X has no remaining object columns or NaNs
        non_numeric = self.X.select_dtypes(exclude=[np.number, bool]).columns.tolist()
        if non_numeric:
            raise ValueError(
                f"Categorical feature columns detected ({', '.join(non_numeric)}). "
                "Enable 'One-Hot Encode Categorical' before training."
            )

        if self.X.isnull().any().any():
            raise ValueError(
                "Missing values detected in selected features. "
                "Enable a missing value strategy (Drop rows or Impute Mean/Median) before training."
            )

        # Determine task type
        if self.requested_task_type in ("classification", "regression"):
            self.task_type = self.requested_task_type
        elif self.y.dtype == "object" or self.y.dtype.name == "category" or self.y.dtype == "bool" or self.y.nunique() < 10:
            self.task_type = "classification"
        else:
            self.task_type = "regression"

        if self.task_type == "regression" and not pd.api.types.is_numeric_dtype(self.y):
            raise ValueError(f"Target column '{self.target_col}' is non-numeric and cannot be used for regression.")

        # Train-test split (use stratify when safe for classification)
        stratify_target = None
        if self.task_type == "classification":
            min_class_count = self.y.value_counts().min()
            if min_class_count >= 2 and int(len(self.y) * self.test_size) >= self.y.nunique():
                stratify_target = self.y

        self.X_train, self.X_test, self.y_train, self.y_test = train_test_split(
            self.X, self.y, test_size=self.test_size, random_state=RANDOM_STATE, stratify=stratify_target
        )

    def train(self, model_type: str = "random_forest", **hyperparams) -> Dict[str, Any]:
        """Train model with given hyperparameters."""
        if self.task_type == "classification":
            if model_type not in self.CLASSIFICATION_MODELS:
                raise ValueError(f"Unknown classification model: {model_type}")
            ModelClass = self.CLASSIFICATION_MODELS[model_type]
        else:
            if model_type not in self.REGRESSION_MODELS:
                raise ValueError(f"Unknown regression model: {model_type}")
            ModelClass = self.REGRESSION_MODELS[model_type]

        # Build default kwargs for specific estimators
        default_kwargs: Dict[str, Any] = {}
        if model_type == "svm":
            default_kwargs["probability"] = True
        if model_type == "logistic_regression":
            default_kwargs["max_iter"] = 1000
        if model_type in ("random_forest", "gradient_boosting"):
            default_kwargs["random_state"] = RANDOM_STATE

        # Filter hyperparams to valid ones for the model
        valid_params: Dict[str, Any] = dict(default_kwargs)
        try:
            model_instance = ModelClass()
            valid_param_names = model_instance.get_params().keys()
            for k, v in hyperparams.items():
                if k in valid_param_names and v is not None and v != "":
                    valid_params[k] = v
        except Exception:
            pass

        self.model = ModelClass(**valid_params)
        self.model.fit(self.X_train, self.y_train)

        return {
            "status": "success",
            "task_type": self.task_type,
            "model_type": model_type,
            "train_set_size": len(self.X_train),
            "test_set_size": len(self.X_test),
        }

    def get_model(self):
        """Return trained model."""
        return self.model

    def get_test_data(self) -> Tuple[pd.DataFrame, pd.Series]:
        """Return test data."""
        return self.X_test, self.y_test
