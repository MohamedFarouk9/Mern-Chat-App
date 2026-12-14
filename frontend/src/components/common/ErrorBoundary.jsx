import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { AUDIT_CATEGORIES, logAudit } from '../../core/audit/auditLogger';

/**
 * React Error Boundary isolating unexpected render exceptions so the entire workspace
 * never collapses into a blank screen. Logs crash metadata into the structured audit trail.
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error, info) {
    logAudit({
      category: AUDIT_CATEGORIES.RESILIENCE,
      action: 'UI_ERROR_BOUNDARY_CAUGHT',
      status: 'error',
      meta: {
        message: error?.message,
        componentStack: info?.componentStack?.slice(0, 300),
      },
    });
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-[var(--bg-deep)] p-6">
          <div className="max-w-md w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-2xl p-6 text-center shadow-xl">
            <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center">
              <AlertTriangle size={24} />
            </div>
            <h2 className="text-lg font-bold text-[var(--text-primary)] mb-2">
              Something went wrong in the UI
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mb-5 break-words">
              {this.state.errorMessage}
            </p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={this.handleRecover}
                className="px-4 py-2 rounded-xl bg-[var(--primary)] text-white text-sm font-medium flex items-center gap-2 hover:bg-[var(--primary-hover)] transition-colors cursor-pointer"
              >
                <RotateCcw size={15} />
                Try Recovering
              </button>
              <button
                onClick={() => window.location.reload()}
                className="btn-secondary"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
