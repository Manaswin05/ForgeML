import { BrowserRouter, Routes, Route, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  Database,
  BarChart3,
  Sliders,
  Zap,
  RotateCcw,
  Plus,
  Menu,
  X,
  Check,
  Terminal,
  Cpu,
} from 'lucide-react';
import { apiService } from './api';
import type { SessionStatus } from './api';
import { ToastProvider } from './components/ToastContext';
import { useToast } from './components/toast';
import { ConfirmModal } from './components/UiPrimitives';
import HomePage from './pages/HomePage';
import DatasetsPage from './pages/DatasetsPage';
import AnalysisPage from './pages/AnalysisPage';
import TrainPage from './pages/TrainPage';
import PredictPage from './pages/PredictPage';
import './index.css';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/datasets', label: 'Dataset Store', icon: Database, end: false },
  { to: '/analysis', label: 'Analysis', icon: BarChart3, end: false },
  { to: '/train', label: 'Train Pipeline', icon: Sliders, end: false },
  { to: '/predict', label: 'Predict & Models', icon: Zap, end: false },
];

const pipelineSteps = [
  { step: '01', label: 'Data', to: '/' },
  { step: '02', label: 'Analyze', to: '/analysis' },
  { step: '03', label: 'Train', to: '/train' },
  { step: '04', label: 'Predict', to: '/predict' },
];

function Sidebar({
  status,
  apiOnline,
  mobileOpen,
  onCloseMobile,
  onNewSession,
}: {
  status: SessionStatus | null;
  apiOnline: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNewSession: () => void;
}) {
  const navigate = useNavigate();

  const handlePrimaryCta = () => {
    onCloseMobile();
    if (status?.has_data) {
      onNewSession();
    } else {
      navigate('/');
    }
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 md:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-64 bg-[#1c1b1b] border-r border-[#262626] flex flex-col shrink-0 transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-[#262626] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-white text-[#141313] flex items-center justify-center shrink-0">
              <Cpu size={17} strokeWidth={2.2} />
            </div>
            <div>
              <div className="font-mono text-sm font-bold tracking-tight text-white">
                ForgeML
              </div>
              <div className="font-mono text-[10px] tracking-wider text-[#8e9192]">
                v2.0.0 · OBSIDIAN
              </div>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="md:hidden text-[#8e9192] hover:text-white p-1"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        {/* Action CTA */}
        <div className="px-4 py-4">
          <button
            onClick={handlePrimaryCta}
            className="w-full bg-white text-[#141313] hover:bg-[#e5e2e1] transition-colors py-2 px-3 rounded font-mono text-xs font-semibold tracking-wide flex items-center justify-center gap-2"
          >
            <Plus size={14} strokeWidth={2.5} />
            {status?.has_data ? 'New Experiment' : 'Load Dataset'}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 flex flex-col gap-0.5 px-2 overflow-y-auto">
          <div className="px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-[#8e9192]">
            Workspace
          </div>
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded font-mono text-xs transition-all duration-150 ${
                  isActive
                    ? 'bg-white text-[#141313] font-semibold translate-x-0.5'
                    : 'text-[#c4c7c8] hover:text-white hover:bg-[#2a2a2a]'
                }`
              }
            >
              <Icon size={16} strokeWidth={1.9} className="shrink-0" />
              <span className="truncate">{label}</span>
              {to === '/train' && (status?.experiments_count ?? 0) > 0 && (
                <span className="ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#2a2a2a] text-[#c4c7c8]">
                  {status?.experiments_count}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Session Telemetry Footer */}
        <div className="p-3.5 border-t border-[#262626] bg-[#141313] flex flex-col gap-2">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#8e9192]">
              Engine Status
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#c4c7c8]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  apiOnline ? 'bg-emerald-400' : 'bg-red-400 animate-pulse'
                }`}
              />
              {apiOnline ? 'API ONLINE' : 'OFFLINE'}
            </span>
          </div>

          <div className="bg-[#1c1b1b] border border-[#262626] rounded px-2.5 py-2 flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                status?.has_data ? 'bg-emerald-400' : 'bg-[#444748]'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[11px] text-white truncate">
                {status?.has_data
                  ? status.dataset_name || 'Active Dataset'
                  : 'No dataset loaded'}
              </div>
              <div className="font-mono text-[10px] text-[#8e9192]">
                {status?.has_data
                  ? `${status.data_rows.toLocaleString()} rows · ${status.data_columns ?? '?'} cols`
                  : 'Upload CSV or pick from store'}
              </div>
            </div>
          </div>

          {status?.has_model && (
            <div className="bg-[#1c1b1b] border border-[#262626] rounded px-2.5 py-2 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[11px] text-white truncate">
                  {status.model_name || status.model_type}
                </div>
                <div className="font-mono text-[10px] text-[#8e9192] uppercase">
                  {status.task_type || 'model'} ready
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function TopBar({
  status,
  onOpenMobile,
  onRequestReset,
}: {
  status: SessionStatus | null;
  onOpenMobile: () => void;
  onRequestReset: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const pageMap: Record<string, { title: string; code: string }> = {
    '/': { title: 'Data Workspace', code: 'INGESTION' },
    '/datasets': { title: 'Dataset Store', code: 'CATALOG' },
    '/analysis': { title: 'Exploratory Analysis', code: 'DIAGNOSTICS' },
    '/train': { title: 'Model Configuration', code: 'TRAINING' },
    '/predict': { title: 'Inference & Registry', code: 'DEPLOY' },
  };
  const page = pageMap[location.pathname] ?? { title: 'ForgeML', code: 'WORKSTATION' };

  const isStepComplete = (step: string) => {
    if (step === '01') return Boolean(status?.has_data);
    if (step === '02') return Boolean(status?.has_data);
    if (step === '03') return Boolean(status?.has_model);
    if (step === '04') return Boolean(status?.has_model);
    return false;
  };

  return (
    <header className="h-14 shrink-0 bg-[#141313] border-b border-[#262626] px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobile}
          className="md:hidden text-[#c4c7c8] hover:text-white p-1.5 rounded border border-[#262626] bg-[#1c1b1b]"
          aria-label="Open menu"
        >
          <Menu size={16} />
        </button>
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[#262626] bg-[#201f1f] text-[#8e9192] hidden sm:inline-block">
            {page.code}
          </span>
          <h1 className="text-sm font-semibold text-white truncate">{page.title}</h1>
        </div>
      </div>

      {/* Pipeline Stepper */}
      <div className="hidden lg:flex items-center gap-1 bg-[#0e0e0e] border border-[#262626] rounded px-2 py-1">
        {pipelineSteps.map((item, idx) => {
          const active = location.pathname === item.to;
          const done = isStepComplete(item.step);
          return (
            <div key={item.step} className="flex items-center">
              <button
                onClick={() => navigate(item.to)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded font-mono text-[11px] transition-colors ${
                  active
                    ? 'bg-[#2a2a2a] text-white font-semibold'
                    : 'text-[#8e9192] hover:text-[#e5e2e1]'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] border ${
                    done
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                      : active
                      ? 'border-white text-white'
                      : 'border-[#353434] text-[#8e9192]'
                  }`}
                >
                  {done ? <Check size={9} strokeWidth={3} /> : item.step}
                </span>
                {item.label}
              </button>
              {idx < pipelineSteps.length - 1 && (
                <span className="text-[#353434] px-0.5 font-mono text-xs">/</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <a
          href="/docs"
          target="_blank"
          rel="noreferrer"
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#262626] bg-[#1c1b1b] text-[#c4c7c8] hover:text-white hover:bg-[#2a2a2a] font-mono text-[11px] transition-colors"
        >
          <Terminal size={12} />
          API
        </a>
        {(status?.has_data || status?.has_model) && (
          <button
            onClick={onRequestReset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 font-mono text-[11px] transition-colors"
          >
            <RotateCcw size={12} />
            <span className="hidden sm:inline">Reset Session</span>
          </button>
        )}
      </div>
    </header>
  );
}

function AppShell() {
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [apiOnline, setApiOnline] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const { addToast } = useToast();

  const fetchStatus = useCallback(async () => {
    try {
      const res = await apiService.getStatus();
      setStatus(res.data);
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    }
  }, []);

  const handleResetConfirm = async () => {
    setConfirmReset(false);
    try {
      await apiService.resetSession();
      await fetchStatus();
      addToast('Workspace session reset cleanly.', 'info');
    } catch {
      addToast('Failed to reset session.', 'error');
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, apiOnline ? 5000 : 1500);
    return () => clearInterval(interval);
  }, [fetchStatus, apiOnline]);

  return (
    <div className="min-h-screen flex bg-[#0A0A0A] text-[#e5e2e1]">
      <Sidebar
        status={status}
        apiOnline={apiOnline}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onNewSession={() => setConfirmReset(true)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopBar
          status={status}
          onOpenMobile={() => setMobileOpen(true)}
          onRequestReset={() => setConfirmReset(true)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {!apiOnline && (
            <div className="mb-4 rounded border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 font-mono text-xs text-amber-300 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
              Connecting to ForgeML backend API on port 8000...
            </div>
          )}
          <Routes>
            <Route path="/" element={<HomePage status={status} onUpload={fetchStatus} />} />
            <Route path="/datasets" element={<DatasetsPage apiOnline={apiOnline} onLoad={fetchStatus} />} />
            <Route path="/analysis" element={<AnalysisPage status={status} />} />
            <Route path="/train" element={<TrainPage status={status} onTrain={fetchStatus} />} />
            <Route path="/predict" element={<PredictPage status={status} onModelChange={fetchStatus} />} />
          </Routes>
        </main>
      </div>

      <ConfirmModal
        open={confirmReset}
        title="Reset Workspace Session?"
        message="This will clear the currently loaded dataset, trained model, and session experiment history from memory."
        confirmLabel="Reset Workspace"
        onConfirm={handleResetConfirm}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
