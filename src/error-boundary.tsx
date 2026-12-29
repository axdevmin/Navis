import * as React from "react";

type Props = {
  /** À la place de ce qui a échoué ; une fonction reçoit de quoi réessayer. */
  fallback?: React.ReactNode | ((retry: () => void) => React.ReactNode);
  children: React.ReactNode;
};

type State = {
  hasError: boolean;
  error: Error | null;
};

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  retry = () => this.setState({ hasError: false, error: null });

  render() {
    if (this.state.hasError) {
      const { fallback } = this.props;
      if (typeof fallback === "function") return fallback(this.retry);
      if (fallback !== undefined) return fallback;
      return (
        <div
          style={{
            padding: 20,
            fontFamily: "sans-serif",
            color: "#e53e3e",
          }}
        >
          <h2>Une erreur est survenue</h2>
          <pre
            style={{
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontSize: 14,
            }}
          >
            {this.state.error?.message}
          </pre>
          <button
            onClick={this.retry}
            style={{ marginTop: 10, padding: "8px 16px" }}
          >
            Réessayer
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
