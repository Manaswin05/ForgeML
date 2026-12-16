<div align="center">

# ForgeML — v2.0.0

**No-Code Machine Learning Training, Data Profiling & Inference Workstation**

[![Version](https://img.shields.io/badge/version-2.0.0-ffffff?style=flat-square&labelColor=141313)](https://github.com/Manaswin05/ForgeML)
[![Python](https://img.shields.io/badge/python-3.10%2B-blue?style=flat-square&labelColor=141313)](https://www.python.org/downloads/)
[![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&labelColor=141313)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.104%2B-00a393?style=flat-square&labelColor=141313)](https://fastapi.tiangolo.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=flat-square&labelColor=141313)](https://opensource.org/licenses/MIT)

*Ingest datasets, understand schema & distributions instantly, preprocess features, benchmark and train ML models, and run live inference — without writing boilerplate ML code.*

</div>

---

## What's New in v2.0.0

- **Obsidian Command UI Overhaul**: Rebuilt React + TypeScript + Tailwind CSS v4 interface with dark monochrome workstation styling, responsive mobile drawer navigation, 4-stage pipeline stepper (`Data → Analyze → Train → Predict`), toast notifications, and session telemetry.
- **Instant Data Description on Upload**: Replaced slow pairplot generation with immediate statistical profiling (`completeness_pct`, quartiles `Q1/Median/Q3`, skewness, IQR outlier counts, 10-bin histograms, top categorical value breakdowns, correlation pairs, and automated data readiness warnings).
- **Robust File Upload & Dataset Store**: Added automatic encoding (`UTF-8`, `UTF-8-SIG`, `CP1252`, `Latin-1`) and delimiter fallbacks for manual uploads, plus curated GitHub CSVs, OpenML search, raw CSV URL loading, and direct platform search redirection (**Kaggle**, **Google Dataset Search**, **Hugging Face**, **GitHub**).
- **Full-Stack Training & Inference Studio**: Fixed `/api/profile` and `/api/train` schema alignment, protected target columns from feature encoding/scaling, added dynamic algorithm & hyperparameter controls, visual Confusion Matrix heatmaps, session experiment history, `.pkl` artifact registry (`backend/models/`), and class probability breakdown charts.
- **Faster Dev Startup**: Lazy-loaded heavy ML imports (`pandas`, `scikit-learn`, `matplotlib`, `seaborn`) in FastAPI routes so `npm run dev` boots the API and Vite proxy cleanly in seconds.

---

## Quick Start

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** and **npm**

### 1. Install Dependencies
```bash
npm run setup
```
*(Or manually: `pip install -r backend/requirements.txt`, `npm install`, and `npm install --prefix frontend`.)*

### 2. Start Development Servers (Recommended)
```bash
npm run dev
```
This launches both servers concurrently:
- **Frontend UI (Vite)**: `http://localhost:5173`
- **Backend API (FastAPI)**: `http://127.0.0.1:8000` (API docs at `/docs`)

### Alternative Runners
```bash
python run.py dev      # Start FastAPI dev server on port 8000
python run.py prod     # Start FastAPI production server
python run.py test     # Run API smoke tests (test_api.py)
python run.py clean    # Clean Python __pycache__ directories
python run.py reset    # Reset backend models and datasets folders
```
On Windows you can also use `run.bat [command]`, or `make dev` / `make test` with `Makefile`.

### Docker / Production Build
```bash
npm run build          # Builds frontend/dist via tsc + vite build
docker build -t forgeml:2.0.0 .
docker run -p 8000:8000 forgeml:2.0.0
```
The multi-stage `Dockerfile` builds `frontend/dist` and mounts it as static files served directly by FastAPI on `$PORT` (default `8000`).

---

## Core Workflow

1. **Data Workspace (`/`)**
   - Drag & drop or select `.csv`, `.tsv`, or `.xlsx` files, or one-click load sample benchmarks (`Iris`, `Titanic`, `California Housing`, `Restaurant Tips`).
   - Review KPI tiles (`Rows`, `Columns`, `Completeness %`, `Duplicates`), automated quality insights, per-column histograms/top categories, and searchable data preview rows.
2. **Dataset Store (`/datasets`)**
   - Search curated datasets and OpenML public datasets, paste any raw CSV URL, or jump directly to **Kaggle**, **Google Dataset Search**, **Hugging Face**, or **GitHub** for any query.
3. **Data Description & Analysis (`/analysis`)**
   - Explore the instant **Data Description** tab (column distributions, quartiles, skewness, IQR outliers, high-correlation pairs) and run target-specific dark-themed plots + 3-fold CV baseline benchmarks.
4. **Train Pipeline (`/train`)**
   - Select target & features, configure missing value strategy (`Median`, `Mean`, `Drop`, `Ignore`), categorical mode imputation, duplicate removal, one-hot encoding, and `Standard` / `MinMax` scaling.
   - Tune hyperparameters across classification and regression algorithms, inspect evaluation metrics and confusion matrices, compare session experiment runs, and export compressed `.pkl` models.
5. **Predict & Models (`/predict`)**
   - Run single-row predictions (with `Fill Sample Row`, confidence bar, and class probability distribution chart), load saved `.pkl` models from `backend/models/`, or upload custom `.pkl` files.

---

## Supported Algorithms & Metrics

| Task | Algorithms | Evaluation Metrics |
| --- | --- | --- |
| **Classification** | Random Forest, Gradient Boosting, Logistic Regression, SVM, KNN, Gaussian Naive Bayes | Accuracy, Precision, Recall, F1 Score, Confusion Matrix |
| **Regression** | Random Forest, Gradient Boosting, Linear Regression, Ridge Regression, Lasso Regression, SVR, KNN | MAE, MSE, RMSE, R² Score |

---

## API Reference

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | API health check |
| `GET` | `/api/status` | Active session dataset, model, and experiment count |
| `DELETE` | `/api/reset` | Reset active session dataset, model, and history |
| `POST` | `/api/upload` | Upload CSV/TSV/XLSX dataset |
| `GET` | `/api/preview` | Get current dataset metadata and preview rows |
| `GET` | `/api/profile` | Full statistical profile, histograms, and insights |
| `GET` | `/api/search_datasets` | Search curated/OpenML datasets + external links |
| `POST` | `/api/load_dataset_url` | Load dataset from a remote CSV URL |
| `POST` | `/api/analysis` | Target correlation heatmap, feature plots, 3-fold CV benchmark |
| `GET` | `/api/algorithms` | Supported algorithms and hyperparameter schemas |
| `POST` | `/api/train` | Run preprocessing pipeline and train model |
| `GET` | `/api/experiments` | List training runs in current session |
| `GET` | `/api/sample_row` | Fetch sample feature vector from active dataset |
| `POST` | `/api/predict` | Run inference with confidence & class probabilities |
| `GET` | `/api/models` | List saved `.pkl` models in `backend/models/` |
| `POST` | `/api/models/load/{filename}` | Load a saved `.pkl` model into active session |
| `POST` | `/api/upload_model` | Upload a `.pkl` model file |
| `POST` | `/api/export` | Export active trained model and metadata JSON |
| `GET` | `/api/download/{filename}` | Download exported `.pkl` model |

---

## Project Structure

```text
ForgeML/
├── backend/
│   ├── app.py                  # FastAPI entry point & static SPA serving
│   ├── config.py               # API metadata (v2.0.0) & directory config
│   ├── requirements.txt        # Python dependencies
│   ├── api/
│   │   ├── routes.py           # REST API endpoints & session state
│   │   └── schemas.py          # Pydantic request/response models
│   ├── core/
│   │   ├── analyzer.py         # Dark-themed plots & CV baseline comparison
│   │   ├── cleaner.py          # Target-safe cleaning, encoding & scaling
│   │   ├── evaluator.py        # Classification & regression evaluation
│   │   ├── exporter.py         # Compressed pickle model & metadata I/O
│   │   ├── loader.py           # CSV/TSV/XLSX loader with encoding fallbacks
│   │   ├── profiler.py         # Quartiles, histograms, outliers & insights
│   │   └── trainer.py          # Model training & hyperparameter schema
│   └── models/                 # Exported & sample .pkl model artifacts
├── frontend/
│   ├── index.html
│   ├── package.json            # React 19, Vite 8, Tailwind v4, Recharts
│   ├── vite.config.ts          # Dev proxy (/api -> http://127.0.0.1:8000)
│   └── src/
│       ├── App.tsx             # Obsidian Command shell, sidebar & stepper
│       ├── api.ts              # Typed API client
│       ├── components/         # Toast notifications & UI primitives
│       └── pages/              # Home, Datasets, Analysis, Train, Predict
├── docs/                       # Architecture & setup documentation
├── Dockerfile                  # Multi-stage Node + Python production image
├── render.yaml                 # Render deployment blueprint
├── run.py                      # Python task runner
├── run.bat                     # Windows runner
├── Makefile                    # Make shortcuts
├── test_api.py                 # End-to-end API smoke test
└── package.json                # Root dev/build scripts
```

---

## Testing

With the backend server running (`python run.py dev`), execute:

```bash
python test_api.py
# or
python run.py test
```

For frontend static checks and production bundle verification:

```bash
npm run lint --prefix frontend
npm run build --prefix frontend
```

## License

MIT License
