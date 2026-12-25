import { Component, type ErrorInfo, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Selection } from "./pages/Selection";
import { Auction } from "./pages/Auction";
import { BattleSimulation } from "./pages/BattleSimulation";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled UI error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="arena-shell" style={{ paddingTop: "4rem" }}>
          <div className="arena-panel" style={{ padding: "2rem", textAlign: "center" }}>
            <h1 className="arena-title">SOMETHING WENT WRONG</h1>
            <p className="arena-subtitle">{this.state.error.message}</p>
            <button className="arena-btn" type="button" onClick={() => window.location.reload()}>
              RELOAD ARENA
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Selection />} />
          <Route path="/auction" element={<Auction />} />
          <Route path="/battle" element={<BattleSimulation />} />
          {/* Legacy routes redirect into the auction; they never show a roster. */}
          <Route path="/reveal" element={<Navigate to="/auction" replace />} />
          <Route path="/gallery" element={<Navigate to="/auction" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
