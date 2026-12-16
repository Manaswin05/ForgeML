import { useState, useCallback, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { ToastContext, type ToastType } from './toast';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

let toastSeq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = ++toastSeq;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => removeToast(id), 4500);
    },
    [removeToast]
  );

  const iconMap = {
    success: <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />,
    error: <AlertCircle size={15} className="text-red-400 shrink-0" />,
    warning: <AlertTriangle size={15} className="text-amber-400 shrink-0" />,
    info: <Info size={15} className="text-sky-400 shrink-0" />,
  };

  const borderMap = {
    success: 'border-emerald-500/30',
    error: 'border-red-500/30',
    warning: 'border-amber-500/30',
    info: 'border-sky-500/30',
  };

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 bg-[#141313] border ${borderMap[t.type]} text-[#e5e2e1] px-3.5 py-2.5 rounded shadow-2xl fade-in`}
          >
            <span className="mt-0.5">{iconMap[t.type]}</span>
            <span className="text-xs font-mono leading-relaxed flex-1">{t.message}</span>
            <button
              onClick={() => removeToast(t.id)}
              className="text-[#8e9192] hover:text-white transition-colors p-0.5"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
