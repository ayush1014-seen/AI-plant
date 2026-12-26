import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("FloraLens UI error:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-boundary" role="alert">
          <div className="card error-boundary-card">
            <h1>Something went wrong</h1>
            <p>FloraLens AI encountered an unexpected interface error. Reload the page to continue.</p>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload application
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
