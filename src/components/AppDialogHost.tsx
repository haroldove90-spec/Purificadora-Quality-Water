import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  X,
  HelpCircle
} from 'lucide-react';
import {
  APP_DIALOG_EVENTS,
  AppConfirmRequest,
  AppToastEventDetail,
  showAppToast
} from '../utils/appDialogs';

export default function AppDialogHost() {
  const [toasts, setToasts] = useState<AppToastEventDetail[]>([]);
  const [confirmQueue, setConfirmQueue] = useState<AppConfirmRequest[]>([]);

  useEffect(() => {
    const originalAlert = window.alert;

    // Intercept native window.alert calls so every legacy alert renders as an in-app toast
    window.alert = (message?: any) => {
      showAppToast(String(message ?? ''));
    };

    const handleToast = (e: Event) => {
      const detail = (e as CustomEvent<AppToastEventDetail>).detail;
      if (!detail) return;
      setToasts((prev) => [...prev.slice(-3), detail]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== detail.id));
      }, detail.durationMs || 4800);
    };

    const handleConfirm = (e: Event) => {
      const detail = (e as CustomEvent<AppConfirmRequest>).detail;
      if (!detail) return;
      setConfirmQueue((prev) => [...prev, detail]);
    };

    window.addEventListener(APP_DIALOG_EVENTS.TOAST, handleToast);
    window.addEventListener(APP_DIALOG_EVENTS.CONFIRM, handleConfirm);

    return () => {
      window.alert = originalAlert;
      window.removeEventListener(APP_DIALOG_EVENTS.TOAST, handleToast);
      window.removeEventListener(APP_DIALOG_EVENTS.CONFIRM, handleConfirm);
    };
  }, []);

  const activeConfirm = confirmQueue[0] || null;

  const resolveConfirm = (accepted: boolean) => {
    if (!activeConfirm) return;
    activeConfirm.resolve(accepted);
    setConfirmQueue((prev) => prev.slice(1));
  };

  useEffect(() => {
    if (!activeConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resolveConfirm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeConfirm]);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const getToastStyles = (variant: AppToastEventDetail['variant']) => {
    switch (variant) {
      case 'success':
        return {
          container: 'bg-slate-900 border-emerald-500/40 text-white',
          iconWrap: 'bg-emerald-500/20 text-emerald-400',
          icon: CheckCircle2
        };
      case 'error':
        return {
          container: 'bg-slate-900 border-rose-500/50 text-white',
          iconWrap: 'bg-rose-500/20 text-rose-400',
          icon: AlertCircle
        };
      case 'warning':
        return {
          container: 'bg-slate-900 border-amber-500/50 text-white',
          iconWrap: 'bg-amber-500/20 text-amber-400',
          icon: AlertTriangle
        };
      default:
        return {
          container: 'bg-slate-900 border-sky-500/40 text-white',
          iconWrap: 'bg-sky-500/20 text-sky-400',
          icon: Info
        };
    }
  };

  return (
    <>
      {/* In-App Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[400px] z-[9998] flex flex-col gap-2.5 pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => {
            const style = getToastStyles(toast.variant);
            const Icon = style.icon;
            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className={`pointer-events-auto rounded-2xl border shadow-2xl p-4 flex items-start gap-3 backdrop-blur-md ${style.container}`}
              >
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.iconWrap}`}>
                  <Icon size={18} />
                </div>
                <p className="flex-1 text-xs font-bold leading-relaxed whitespace-pre-line break-words pt-0.5">
                  {toast.message}
                </p>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Cerrar aviso"
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* In-App Confirmation Modal */}
      <AnimatePresence>
        {activeConfirm && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => resolveConfirm(false)}
              className="absolute inset-0 bg-slate-950/65 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-[32px] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-7 space-y-5"
            >
              <div className="flex items-start gap-4">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                    activeConfirm.destructive
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-500'
                      : 'bg-sky-50 dark:bg-sky-950/50 text-sky-500'
                  }`}
                >
                  {activeConfirm.destructive ? <AlertTriangle size={24} /> : <HelpCircle size={24} />}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-black uppercase italic tracking-tight text-slate-800 dark:text-white">
                    {activeConfirm.title}
                  </h3>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed mt-2 whitespace-pre-line">
                    {activeConfirm.message}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => resolveConfirm(false)}
                  className="px-5 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-black text-[11px] uppercase tracking-wider transition-all active:scale-95 cursor-pointer"
                >
                  {activeConfirm.cancelLabel}
                </button>
                <button
                  type="button"
                  onClick={() => resolveConfirm(true)}
                  className={`px-6 py-3 rounded-2xl font-black text-[11px] uppercase tracking-wider text-white shadow-lg transition-all active:scale-95 cursor-pointer ${
                    activeConfirm.destructive
                      ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-500/25'
                      : 'bg-sky-500 hover:bg-sky-600 shadow-sky-500/25'
                  }`}
                >
                  {activeConfirm.confirmLabel}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
