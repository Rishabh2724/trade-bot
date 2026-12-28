"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useSymbolParams } from "@/lib/params";
import { SYMBOLS, TIMEFRAMES } from "@/lib/symbols";

export default function TopBar() {
  const pathname = usePathname();
  const { symbol, timeframe, set } = useSymbolParams();
  const showPickers = pathname === "/";

  return (
    <header className="app-header">
      <Link className="brand" href="/" aria-label="Trade Copilot home">
        <span>
          <span className="brand-name">TRADE COPILOT</span>
          <span className="brand-subtitle">Market intelligence</span>
        </span>
      </Link>

      <span className="topbar-context">
        {showPickers ? "MARKET DESK / OVERVIEW" : "RESEARCH / COPILOT"}
      </span>

      {showPickers ? (
        <div className="topbar-tools">
          <label className="sr-only" htmlFor="symbol-select">
            Market
          </label>
          <select
            id="symbol-select"
            value={symbol}
            onChange={(event) => set("symbol", event.target.value)}
            className="control-select"
          >
            {SYMBOLS.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Timeframe"
            className="timeframe-group"
          >
            {TIMEFRAMES.map((entry) => (
              <button
                key={entry.tf}
                type="button"
                aria-pressed={entry.tf === timeframe}
                onClick={() => set("tf", entry.tf)}
                className="timeframe-button"
              >
                {entry.tf}
              </button>
            ))}
          </div>

          <label className="sr-only" htmlFor="timeframe-select">
            Timeframe
          </label>
          <select
            id="timeframe-select"
            value={timeframe}
            onChange={(event) => set("tf", event.target.value)}
            className="control-select timeframe-select"
          >
            {TIMEFRAMES.map((entry) => (
              <option key={entry.tf} value={entry.tf}>
                {entry.tf}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <span className="page-status">
          <span className="status-dot" />
          Research assistant
        </span>
      )}
    </header>
  );
}
