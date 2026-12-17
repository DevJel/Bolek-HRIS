import { useEffect, useState } from 'react';
import { GlassModal } from './GlassModal';
import { UiIcon } from './Icons';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  gifSrc?: string;
  requireConfirmationText?: string;
  error?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  gifSrc = '/assets/gifs/bolek-confirm.gif',
  requireConfirmationText,
  error,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [typedText, setTypedText] = useState<string>('');

  useEffect(() => {
    if (!open) {
      setTypedText('');
    }
  }, [open, title, requireConfirmationText]);

  const expectedToken = requireConfirmationText?.trim() || '';
  const requiresTyping = expectedToken.length > 0;
  const isConfirmedMatch =
    !requiresTyping || typedText.trim().toUpperCase() === expectedToken.toUpperCase();

  return (
    <GlassModal open={open} title={title} onClose={loading ? () => {} : onCancel}>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (loading || !isConfirmedMatch) return;
          void onConfirm();
        }}
        noValidate
        className="space-y-5"
      >
        <div className="flex items-center gap-4">
          <img
            src={gifSrc}
            alt=""
            width={52}
            height={52}
            className="w-[52px] h-[52px] rounded-2xl bg-[#F7F7F8] border border-[#E8E8EA] p-1 shrink-0 object-contain"
          />
          <p className="text-sm text-[#4B5563] leading-relaxed">{message}</p>
        </div>

        {requiresTyping && (
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-[#4B5563]">
              Type <strong className="font-mono text-[#374151]">{expectedToken}</strong> to confirm, or Cancel
            </span>
            <input
              type="text"
              autoFocus
              disabled={loading}
              value={typedText}
              onChange={(ev) => setTypedText(ev.target.value)}
              placeholder={expectedToken}
              aria-label={`Type ${expectedToken} to confirm`}
              className="field font-mono text-xs tracking-wider uppercase"
            />
          </label>
        )}

        {error && (
          <p className="text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
            <UiIcon name="alert" size={14} />
            <span>{error}</span>
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={loading}
            data-sound-handled="true"
            onClick={onCancel}
            className="btn-ghost flex-1"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={loading || !isConfirmedMatch}
            aria-busy={loading}
            data-sound-handled="true"
            className={tone === 'danger' ? 'btn-danger flex-1' : 'btn-primary flex-1'}
          >
            {loading ? (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block animate-spin">
                  <UiIcon name="loader" size={15} />
                </span>
                Processing…
              </span>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </form>
    </GlassModal>
  );
}
