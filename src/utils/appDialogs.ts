export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface AppToastEventDetail {
  id: string;
  message: string;
  variant: ToastVariant;
  durationMs?: number;
}

export interface AppConfirmOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface AppConfirmRequest {
  id: string;
  message: string;
  title: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive: boolean;
  resolve: (accepted: boolean) => void;
}

const TOAST_EVENT = 'qw-app-toast';
const CONFIRM_EVENT = 'qw-app-confirm';

export const inferToastVariant = (rawMessage: string): ToastVariant => {
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('error') ||
    lower.includes('falló') ||
    lower.includes('no se pudo') ||
    lower.includes('inválid') ||
    lower.includes('denegado') ||
    lower.includes('❌')
  ) {
    return 'error';
  }
  if (
    lower.includes('⚠️') ||
    lower.includes('advertencia') ||
    lower.includes('atención') ||
    lower.includes('por favor') ||
    lower.includes('obligatorio') ||
    lower.includes('debes ') ||
    lower.includes('no hay registros') ||
    lower.includes('no se encontró')
  ) {
    return 'warning';
  }
  if (
    lower.includes('✅') ||
    lower.includes('éxito') ||
    lower.includes('exito') ||
    lower.includes('registrad') ||
    lower.includes('guardad') ||
    lower.includes('actualizad') ||
    lower.includes('completad') ||
    lower.includes('descargad') ||
    lower.includes('eliminad') ||
    lower.includes('enviad') ||
    lower.includes('confirmad') ||
    lower.includes('aplica')
  ) {
    return 'success';
  }
  return 'info';
};

export const showAppToast = (
  message: string,
  variant?: ToastVariant,
  durationMs: number = 4800
) => {
  if (typeof window === 'undefined') return;
  const cleanMessage = String(message ?? '').trim();
  if (!cleanMessage) return;

  const resolvedVariant = variant || inferToastVariant(cleanMessage);
  const detail: AppToastEventDetail = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    message: cleanMessage,
    variant: resolvedVariant,
    durationMs: resolvedVariant === 'error' ? Math.max(durationMs, 6000) : durationMs
  };
  window.dispatchEvent(new CustomEvent<AppToastEventDetail>(TOAST_EVENT, { detail }));
};

export const appConfirm = (
  message: string,
  options?: AppConfirmOptions
): Promise<boolean> => {
  if (typeof window === 'undefined') return Promise.resolve(false);

  const lower = message.toLowerCase();
  const isDestructive =
    options?.destructive ??
    (lower.includes('eliminar') ||
      lower.includes('vaciar') ||
      lower.includes('irreversible') ||
      lower.includes('restablecer') ||
      lower.includes('borrar'));

  return new Promise<boolean>((resolve) => {
    const detail: AppConfirmRequest = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      message,
      title: options?.title || (isDestructive ? 'Confirmar Acción' : 'Confirmación'),
      confirmLabel: options?.confirmLabel || (isDestructive ? 'Sí, continuar' : 'Confirmar'),
      cancelLabel: options?.cancelLabel || 'Cancelar',
      destructive: isDestructive,
      resolve
    };
    window.dispatchEvent(new CustomEvent<AppConfirmRequest>(CONFIRM_EVENT, { detail }));
  });
};

/**
 * Opens external URLs (WhatsApp, Google Maps, etc.) reliably across mobile browsers,
 * iOS/Android standalone PWAs, and embedded frames without triggering popup blockers.
 */
export const openExternalLink = (url: string) => {
  if (typeof window === 'undefined' || !url) return;

  try {
    const isStandalonePWA =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    const isWhatsAppUrl =
      url.includes('wa.me') ||
      url.includes('api.whatsapp.com') ||
      url.startsWith('whatsapp://');

    // Use a real anchor click (trusted within user gesture, avoids popup blocker)
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.rel = 'noopener noreferrer';
    if (!isStandalonePWA || !isWhatsAppUrl) {
      anchor.target = '_blank';
    }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } catch (err) {
    console.warn('Fallback navigation for external URL:', err);
    window.location.assign(url);
  }
};

export const APP_DIALOG_EVENTS = {
  TOAST: TOAST_EVENT,
  CONFIRM: CONFIRM_EVENT
};
