import pandas as pd
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import seaborn as sns
import io
import base64
from sklearn.model_selection import cross_validate
from sklearn.linear_model import LogisticRegression, LinearRegression
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.svm import SVC, SVR
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler, LabelEncoder

# Obsidian Command dark palette for matplotlib plots
BG_FIG = "#141313"
BG_AX = "#0e0e0e"
TEXT_PRIMARY = "#e5e2e1"
TEXT_MUTED = "#a8a8a8"
GRID_COLOR = "#262626"
ACCENT_COLORS = ["#e5e2e1", "#63b3ed", "#48bb78", "#f6ad55", "#fc8181", "#b794f4"]


def _apply_obsidian_style():
    plt.rcParams.update({
        "figure.facecolor": BG_FIG,
        "axes.facecolor": BG_AX,
        "axes.edgecolor": GRID_COLOR,
        "axes.labelcolor": TEXT_MUTED,
        "axes.titlecolor": TEXT_PRIMARY,
        "xtick.color": TEXT_MUTED,
        "ytick.color": TEXT_MUTED,
        "text.color": TEXT_PRIMARY,
        "grid.color": GRID_COLOR,
        "grid.alpha": 0.6,
        "legend.facecolor": BG_FIG,
        "legend.edgecolor": GRID_COLOR,
        "savefig.facecolor": BG_FIG,
        "savefig.edgecolor": BG_FIG,
        "font.size": 10,
    })


class DatasetAnalyzer:
    @staticmethod
    def _df_to_base64_image(fig):
        buf = io.BytesIO()
        fig.savefig(buf, format="png", bbox_inches="tight", dpi=110, facecolor=BG_FIG)
        plt.close(fig)
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("utf-8")

    @staticmethod
    def get_correlation_matrix(df, cols):
        _apply_obsidian_style()
        numeric_cols = df[cols].select_dtypes(include=[np.number]).columns
        if len(numeric_cols) < 2:
            return None

        corr = df[numeric_cols].corr()

        fig, ax = plt.subplots(figsize=(10, 7))
        sns.heatmap(
            corr,
            annot=len(numeric_cols) <= 12,
            cmap="RdBu_r",
            center=0,
            vmin=-1,
            vmax=1,
            fmt=".2f",
            linewidths=0.5,
            linecolor=GRID_COLOR,
            cbar_kws={"shrink": 0.8},
            ax=ax,
        )
        ax.set_title("Correlation Matrix", pad=12, fontsize=12, fontweight="bold")
        plt.xticks(rotation=35, ha="right")
        plt.yticks(rotation=0)
        return DatasetAnalyzer._df_to_base64_image(fig)

    @staticmethod
    def get_boxplots(df, feature_cols, target_col):
        _apply_obsidian_style()
        numeric_features = df[feature_cols].select_dtypes(include=[np.number]).columns
        if len(numeric_features) == 0:
            return None

        is_target_categorical = df[target_col].dtype == "object" or df[target_col].nunique() < 10

        num_plots = min(len(numeric_features), 6)
        features_to_plot = numeric_features[:num_plots]

        cols = 2
        rows = (num_plots + 1) // 2

        fig, axes = plt.subplots(rows, cols, figsize=(12, 3.8 * rows))
        axes = np.atleast_1d(axes).flatten()

        for i, col in enumerate(features_to_plot):
            ax = axes[i]
            ax.grid(True, linestyle="--", alpha=0.35)
            if is_target_categorical:
                n_cat = max(1, df[target_col].nunique())
                pal = ACCENT_COLORS[:n_cat] if n_cat <= len(ACCENT_COLORS) else "husl"
                sns.boxplot(x=target_col, y=col, hue=target_col, data=df, ax=ax, palette=pal, legend=False)
            else:
                sns.scatterplot(x=target_col, y=col, data=df, ax=ax, alpha=0.6, color="#63b3ed", edgecolor="none")
            ax.set_title(col, fontsize=11, fontweight="bold")
            for spine in ax.spines.values():
                spine.set_color(GRID_COLOR)

        for j in range(num_plots, len(axes)):
            fig.delaxes(axes[j])

        plt.tight_layout()
        return DatasetAnalyzer._df_to_base64_image(fig)

    @staticmethod
    def compare_models(df, feature_cols, target_col):
        clean_df = df[feature_cols + [target_col]].dropna(subset=[target_col]).copy()
        if len(clean_df) < 10:
            return []

        X = pd.get_dummies(clean_df[feature_cols], drop_first=True, dtype=int)
        y = clean_df[target_col]

        if X.empty:
            return []

        is_classification = y.dtype == "object" or y.dtype.name == "category" or y.dtype == "bool" or len(y.unique()) < 10

        imputer = SimpleImputer(strategy="median")
        try:
            X_imputed = imputer.fit_transform(X)
        except Exception:
            X_imputed = X.fillna(0).values

        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(X_imputed)

        if len(X_scaled) > 2000:
            rng = np.random.default_rng(42)
            indices = rng.choice(len(X_scaled), 2000, replace=False)
            X_scaled = X_scaled[indices]
            y = y.iloc[indices]

        results = []
        if is_classification:
            if y.dtype == "object" or y.dtype.name == "category" or y.dtype == "bool":
                y = LabelEncoder().fit_transform(y.astype(str))

            models = {
                "Logistic Regression": LogisticRegression(max_iter=1000),
                "Random Forest": RandomForestClassifier(n_estimators=50, random_state=42),
                "SVM": SVC(probability=True),
            }
            scoring = ["accuracy", "f1_macro"]

            for name, model in models.items():
                try:
                    cv_results = cross_validate(model, X_scaled, y, cv=3, scoring=scoring)
                    results.append({
                        "model": name,
                        "metric1_name": "Accuracy",
                        "metric1_value": f"{cv_results['test_accuracy'].mean():.4f}",
                        "metric2_name": "F1 Score",
                        "metric2_value": f"{cv_results['test_f1_macro'].mean():.4f}",
                    })
                except Exception as e:
                    print(f"Error training {name}: {e}")
        else:
            if not pd.api.types.is_numeric_dtype(y):
                return []
            models = {
                "Linear Regression": LinearRegression(),
                "Random Forest": RandomForestRegressor(n_estimators=50, random_state=42),
                "SVR": SVR(),
            }
            scoring = ["neg_mean_squared_error", "r2"]

            for name, model in models.items():
                try:
                    cv_results = cross_validate(model, X_scaled, y, cv=3, scoring=scoring)
                    rmse = np.sqrt(-cv_results["test_neg_mean_squared_error"].mean())
                    results.append({
                        "model": name,
                        "metric1_name": "RMSE",
                        "metric1_value": f"{rmse:.4f}",
                        "metric2_name": "R2 Score",
                        "metric2_value": f"{cv_results['test_r2'].mean():.4f}",
                    })
                except Exception as e:
                    print(f"Error training {name}: {e}")

        return results
