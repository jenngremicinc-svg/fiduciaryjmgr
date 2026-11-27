import React from 'react';
import { ShieldAlert, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorDetails: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorDetails: null
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsedMessage = error.message || 'An unexpected application error occurred.';
    let parsedDetails: string | null = null;

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.error && parsed.operationType) {
        parsedMessage = `Database ${parsed.operationType} error at "${parsed.path || 'unknown'}": ${parsed.error}`;
        parsedDetails = JSON.stringify(parsed, null, 2);
      }
    } catch {
      // Non-JSON error message
    }

    return {
      hasError: true,
      errorMessage: parsedMessage,
      errorDetails: parsedDetails
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-slate-900 border border-rose-800/60 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-bold text-white">Fiduciary Runtime Guard</h1>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              {this.state.errorMessage}
            </p>
            {this.state.errorDetails && (
              <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs font-mono text-slate-400 overflow-x-auto max-h-48">
                {this.state.errorDetails}
              </pre>
            )}
            <div className="flex justify-end pt-2">
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload Workspace</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
