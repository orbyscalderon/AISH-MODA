import { useEffect, type ReactNode } from 'react';

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Use a wider (max-w-4xl) dialog for content like multi-column row editors. */
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 px-4">
      <div
        className={`max-h-[85vh] w-full overflow-hidden rounded-lg bg-white shadow-xl ${wide ? 'max-w-4xl' : 'max-w-2xl'}`}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between border-b border-surface-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-surface-900">{title}</h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-surface-400 hover:bg-surface-100 hover:text-surface-700"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>
        <div className="max-h-[calc(85vh-7rem)] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="border-t border-surface-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
