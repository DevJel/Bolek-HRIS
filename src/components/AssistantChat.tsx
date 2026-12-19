import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { askAssistant, type AssistantChatMessage } from '../services/api';
import { UiIcon } from './Icons';

export function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages, error, open, sending]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    const conversation = [...messages, { role: 'user' as const, content }];
    setMessages(conversation);
    setDraft('');
    setError('');
    setSending(true);

    try {
      const response = await askAssistant(conversation.slice(-11));
      setMessages((current) => [...current, { role: 'assistant', content: response }]);
    } catch (requestError) {
      setMessages((current) => current.slice(0, -1));
      setDraft(content);
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to reach the assistant. Please try again.',
      );
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <>
      {open && (
        <section
          id="app-help-assistant"
          role="dialog"
          aria-labelledby="app-help-assistant-title"
          className="fixed right-3 bottom-[calc(13rem+env(safe-area-inset-bottom))] z-50 flex h-[min(560px,calc(100dvh-14rem))] w-[calc(100vw-1.5rem)] max-w-[380px] flex-col overflow-hidden rounded-3xl border border-[#D1D5DB] bg-white shadow-2xl sm:right-6 sm:bottom-20 sm:h-[min(560px,calc(100dvh-10rem))] sm:w-[380px]"
        >
          <header className="flex items-center justify-between gap-3 border-b border-[#E4E7EC] bg-[#F7F8FA] px-4 py-3">
            <div className="min-w-0">
              <h2 id="app-help-assistant-title" className="font-display text-sm font-bold">
                Bolek app help
              </h2>
              <p className="text-xs text-[var(--muted)]">General guidance · no HR data access</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close app-help assistant"
              className="icon-btn !h-9 !w-9 shrink-0"
            >
              <UiIcon name="close" size={16} />
            </button>
          </header>

          <div
            ref={logRef}
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
            className="flex-1 space-y-3 overflow-y-auto p-4"
          >
            {messages.length === 0 && (
              <p className="max-w-[90%] rounded-2xl rounded-tl-md bg-[#F1F3F6] px-3.5 py-3 text-sm text-[#374151]">
                Ask me how to navigate the app or use a feature. Please don&apos;t include personal,
                employee, or payroll information.
              </p>
            )}
            {messages.map((message, index) => (
              <p
                key={`${message.role}-${index}`}
                className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-3.5 py-3 text-sm ${
                  message.role === 'user'
                    ? 'ml-auto rounded-tr-md bg-[#5A6270] text-white'
                    : 'rounded-tl-md bg-[#F1F3F6] text-[#374151]'
                }`}
              >
                {message.content}
              </p>
            ))}
            {sending && (
              <p className="rounded-2xl rounded-tl-md bg-[#F1F3F6] px-3.5 py-3 text-sm text-[#6B7280]">
                Thinking…
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-2xl bg-[#F3F4F6] px-3.5 py-3 text-sm text-[#374151]">
                {error}
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="border-t border-[#E4E7EC] p-3">
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                disabled={sending}
                maxLength={1_200}
                rows={2}
                aria-label="Message the app-help assistant"
                placeholder="Ask a general app question…"
                className="field min-h-[48px] resize-none !py-2.5"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending}
                aria-label="Send message"
                className="btn-primary !h-11 !w-11 !min-w-11 !p-0 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <span className="inline-block animate-spin">
                    <UiIcon name="loader" size={17} color="white" />
                  </span>
                ) : (
                  <UiIcon name="send" size={17} color="white" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--muted)]">Enter to send · Shift+Enter for a new line</p>
          </form>
        </section>
      )}

      <button
        type="button"
        aria-label={open ? 'Close app-help assistant' : 'Open app-help assistant'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="fixed right-4 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-40 inline-flex h-12 items-center gap-2 rounded-full bg-[#5A6270] px-4 text-sm font-semibold text-white shadow-xl transition hover:bg-[#4B5361] sm:right-6 sm:bottom-6"
      >
        <UiIcon name={open ? 'close' : 'chat'} size={18} color="white" />
        <span>App help</span>
      </button>
    </>
  );
}
