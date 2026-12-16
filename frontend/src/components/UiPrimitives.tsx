import type { ReactNode } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export function Panel({
  title,
  subtitle,
  icon,
  actions,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section
      className={`bg-[#201f1f] border border-[#262626] rounded flex flex-col overflow-hidden ${className}`}
    >
      {(title || actions) && (
        <div className="px-4 py-3 border-b border-[#262626] bg-[#141313] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {icon && <span className="text-[#8e9192] shrink-0">{icon}</span>}
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-white truncate">
                {title}
              </h3>
            </div>
            {subtitle && (
              <p className="text-xs text-[#8e9192] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={noPadding ? 'flex-1' : 'p-4 flex-1'}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const toneClass = {
    default: 'text-white',
    success: 'text-emerald-400',
    warning: 'text-amber-400',
    danger: 'text-red-400',
    info: 'text-sky-400',
  }[tone];

  return (
    <div className="bg-[#201f1f] border border-[#262626] rounded p-5 flex flex-col justify-between gap-2 hover:border-[#3a3939] transition-colors">
      <div className="font-mono text-[11px] font-medium uppercase tracking-widest text-[#8e9192]">
        {label}
      </div>
      <div className={`font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums ${toneClass}`}>
        {value}
      </div>
      {sub && <div className="font-mono text-[11px] text-[#8e9192]">{sub}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = 'muted',
}: {
  children: ReactNode;
  tone?: 'muted' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const styles = {
    muted: 'bg-[#2a2a2a] text-[#c4c7c8] border-[#353434]',
    primary: 'bg-white text-[#141313] border-white font-semibold',
    success: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    warning: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
    danger: 'bg-red-500/10 text-red-400 border-red-500/25',
    info: 'bg-sky-500/10 text-sky-400 border-sky-500/25',
  }[tone];

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10px] uppercase tracking-wider whitespace-nowrap ${styles}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="bg-[#201f1f] border border-[#262626] rounded p-12 flex flex-col items-center justify-center text-center">
      <div className="w-12 h-12 rounded border border-[#262626] bg-[#141313] flex items-center justify-center text-[#c4c7c8] mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-white mb-1">{title}</h3>
      <p className="text-xs text-[#8e9192] max-w-md mb-5 leading-relaxed">{description}</p>
      {action}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#141313] border border-[#262626] rounded max-w-md w-full p-5 shadow-2xl fade-in">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-400">
              <AlertTriangle size={16} />
            </div>
            <h3 className="text-sm font-semibold text-white">{title}</h3>
          </div>
          <button
            onClick={onCancel}
            className="text-[#8e9192] hover:text-white transition-colors"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>
        <p className="text-xs text-[#c4c7c8] leading-relaxed mb-5">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded border border-[#262626] bg-[#201f1f] text-xs font-mono text-[#c4c7c8] hover:text-white hover:bg-[#2a2a2a] transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-3.5 py-1.5 rounded bg-red-500 text-white text-xs font-mono font-semibold hover:bg-red-600 transition-colors"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
