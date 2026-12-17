import { Component, type ErrorInfo, type ReactNode } from 'react';
import { UiIcon } from './Icons';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Handled cleanly by user recovery screen
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F8F9FB] text-[#374151]">
          <div className="glass-card max-w-[420px] w-full p-7 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#F3F4F6] mx-auto grid place-items-center text-[#5A6270]">
              <UiIcon name="alert" size={22} />
            </div>
            <h1 className="font-display font-bold text-lg">Something went wrong</h1>
            <p className="text-sm text-[var(--muted)]">
              Please reload the workspace to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary w-full"
            >
              <UiIcon name="rotateCcw" size={15} color="white" /> Reload workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
