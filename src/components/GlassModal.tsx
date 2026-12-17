import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { UiIcon } from './Icons';

interface GlassModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function GlassModal({ open, title, onClose, children }: GlassModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={onClose}
            className="absolute inset-0 bg-[#6B7280]/20 backdrop-blur-[4px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            className="relative z-10 w-full sm:max-w-[480px] glass-strong !bg-white/95 rounded-t-[24px] sm:rounded-[24px] !rounded-b-none sm:!rounded-b-[24px] p-5 sm:p-7 shadow-2xl max-h-[88vh] overflow-y-auto"
            style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="font-display font-bold text-lg tracking-tight">{title}</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="icon-btn !w-9 !h-9"
              >
                <UiIcon name="close" size={16} />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
