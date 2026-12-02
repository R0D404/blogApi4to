import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastItem {
  id: string;
  title?: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant, title?: string) => void;
  showWebhookToast: (actionLabel: string, webhookStatus: string) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_DURATION_MS = 5500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const scheduleDismiss = useCallback(
    (id: string) => {
      const existing = timersRef.current.get(id);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, TOAST_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const pauseDismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "info", title?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, message, variant }]);
      scheduleDismiss(id);
    },
    [scheduleDismiss],
  );

  const showWebhookToast = useCallback(
    (actionLabel: string, webhookStatus: string) => {
      if (webhookStatus === "dispatched") {
        showToast(
          `${actionLabel}. Webhook de despliegue enviado correctamente (webhook_status: dispatched).`,
          "success",
          "Operación completada",
        );
        return;
      }
      if (webhookStatus === "skipped_no_config") {
        showToast(
          `${actionLabel}. Webhook omitido porque GITHUB_TOKEN/GITHUB_REPO no están configurados (webhook_status: skipped_no_config).`,
          "info",
          "Operación completada",
        );
        return;
      }
      showToast(
        `${actionLabel}, pero el webhook devolvió estado "${webhookStatus}".`,
        "warning",
        "Webhook con advertencia",
      );
    },
    [showToast],
  );

  const value = useMemo(
    () => ({ showToast, showWebhookToast, dismissToast }),
    [showToast, showWebhookToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="toast-region"
        role="region"
        aria-label="Notificaciones"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast-card toast-${toast.variant}`}
            role={toast.variant === "error" ? "alert" : "status"}
            onMouseEnter={() => pauseDismiss(toast.id)}
            onMouseLeave={() => scheduleDismiss(toast.id)}
            onFocus={() => pauseDismiss(toast.id)}
            onBlur={() => scheduleDismiss(toast.id)}
          >
            <span className="toast-icon" aria-hidden="true">
              {toast.variant === "success" && <CheckCircle2 size={18} />}
              {toast.variant === "error" && <AlertCircle size={18} />}
              {toast.variant === "warning" && <AlertTriangle size={18} />}
              {toast.variant === "info" && <Info size={18} />}
            </span>
            <div className="toast-body">
              {toast.title ? (
                <strong className="toast-title">{toast.title}</strong>
              ) : null}
              <p className="toast-message">{toast.message}</p>
            </div>
            <button
              type="button"
              className="toast-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="Cerrar notificación"
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
