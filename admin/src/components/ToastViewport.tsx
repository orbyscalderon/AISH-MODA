import { useToast } from '@/context/ToastContext';

const kindStyles: Record<string, string> = {
  success: 'bg-emerald-600 text-white',
  error: 'bg-red-600 text-white',
  info: 'bg-surface-800 text-white',
};

export function ToastViewport() {
  const { toasts, dismiss } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`flex items-start justify-between gap-3 rounded-md px-4 py-3 text-sm shadow-lg ${kindStyles[toast.kind]}`}
        >
          <span className="leading-snug">{toast.message}</span>
          <button
            onClick={() => dismiss(toast.id)}
            className="shrink-0 text-white/70 hover:text-white"
            aria-label="Descartar"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
