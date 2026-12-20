import React from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { reportSystemError } from '../utils/systemErrorTracker';

interface GlobalErrorBoundaryProps {
  children: React.ReactNode;
  activeToolName?: string;
  onReturnHome?: () => void;
}

interface GlobalErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class GlobalErrorBoundary extends React.Component<
  GlobalErrorBoundaryProps,
  GlobalErrorBoundaryState
> {
  constructor(props: GlobalErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): GlobalErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering failure',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    void reportSystemError(
      this.props.activeToolName || 'Gear95 UI',
      error?.message || 'React ErrorBoundary Crash',
      `${error?.stack || ''}\n${info?.componentStack || ''}`
    );
  }

  private handleReturnHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReturnHome) {
      this.props.onReturnHome();
    } else if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-slate-900">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <h1 className="font-display text-xl font-extrabold text-slate-900">
            Something went wrong cleanly
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Gear95 safely isolated this view error so your data stays protected. Our engineering log has been notified.
          </p>
          {this.state.errorMessage && (
            <div className="mt-3 rounded-xl border border-rose-100 bg-rose-50/70 px-3 py-2 text-left font-mono text-[11px] text-rose-700">
              {this.state.errorMessage}
            </div>
          )}
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReturnHome}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
            >
              <Home className="h-4 w-4" />
              <span>Return to Home</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              <RotateCw className="h-4 w-4" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
