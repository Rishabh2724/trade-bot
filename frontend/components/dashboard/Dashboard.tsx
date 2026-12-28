"use client";

import Panel from "@/components/ui/Panel";
import { useAnalysis } from "@/lib/hooks";
import { useSymbolParams } from "@/lib/params";
import { biasClass, formatNumber, formatPrice } from "@/lib/format";
import { findTimeframe } from "@/lib/symbols";
import { clockOf } from "@/lib/time";

import ActionCard from "./ActionCard";
import AlertsFeed from "./AlertsFeed";
import AskCopilot from "./AskCopilot";
import BiasCard from "./BiasCard";
import DataPanel from "./DataPanel";
import MarketFeed from "./MarketFeed";
import PatternsCard from "./PatternsCard";
import TradingViewChart from "./TradingViewChart";
import ZonesCard from "./ZonesCard";

export default function Dashboard() {
  const { symbol, timeframe, set } = useSymbolParams();
  const analysis = useAnalysis(symbol, timeframe);

  const { data, loading, error, stale } = analysis;
  const tv = findTimeframe(timeframe).tv;

  return (
    <div className="dashboard-scroll">
      <div className="dashboard-page">
        <div className="page-heading">
          <div>
            <p className="eyebrow">Digital assets / spot markets</p>
            <h1 className="page-title">Market overview</h1>
            <p className="page-description">
              Price action, structure and trade context in one workspace.
            </p>
          </div>
          <div className="page-status">
            <span className="status-dot" />
            {stale ? "Data may be delayed" : data ? `Updated ${clockOf(analysis.lastUpdated)}` : "Connecting to market data"}
          </div>
        </div>

        <section className="summary-strip" aria-label="Market summary">
          <SummaryCard
            label="Last analyzed price"
            value={formatPrice(data?.market.current_price)}
            note={`${symbol} · ${timeframe}`}
          />
          <SummaryCard
            label="Market trend"
            value={data?.trend ?? "—"}
            note="EMA 50 / EMA 200 regime"
            tone={data ? biasClass(data.trend) : undefined}
            capitalize
          />
          <SummaryCard
            label="Confluence"
            value={data ? `${data.confluence.score} / 5` : "—"}
            note={
              data
                ? `${data.confluence.strength} ${data.confluence.bias} bias`
                : "Awaiting analysis"
            }
            tone={data ? biasClass(data.confluence.bias) : undefined}
            capitalize
          />
          <SummaryCard
            label="RSI · 14"
            value={data ? formatNumber(data.indicators.rsi_14, 1) : "—"}
            note={data?.rsi_condition ?? "Momentum"}
            tone={
              data?.rsi_condition === "overbought"
                ? "text-danger"
                : data?.rsi_condition === "oversold"
                  ? "text-accent"
                  : undefined
            }
            capitalize
          />
        </section>

        <div className="workspace-grid">
          <Panel
            title={`${symbol} · ${timeframe}`}
            meta={
              <button
                type="button"
                onClick={analysis.refresh}
                className="refresh-button"
                aria-label="Refresh market analysis"
              >
                <svg aria-hidden viewBox="0 0 16 16" width="13" height="13" fill="none">
                  <path
                    d="M13 5.5A5.25 5.25 0 1 0 13.2 9M13 2.8v2.9h-2.9"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Refresh
              </button>
            }
            className="dashboard-chart"
            bodyClassName="panel-body--flush"
          >
            <div className="chart-frame">
              <TradingViewChart symbol={symbol} tvInterval={tv} />
            </div>
          </Panel>

          <Panel
            title="Trade thesis"
            meta={data ? `${data.confluence.score}/5` : undefined}
            loading={loading}
            error={error}
            stale={stale}
            className="dashboard-thesis"
          >
            {data ? (
              <div className="flex flex-col gap-4">
                <BiasCard data={data} />
                <PatternsCard data={data} />
                <ActionCard data={data} />
                <AskCopilot symbol={symbol} />
              </div>
            ) : null}
          </Panel>

          <Panel
            title="Price zones & liquidity"
            meta={data ? `${data.fvg.active_count} active gaps` : undefined}
            loading={loading}
            error={error}
            stale={stale}
            isEmpty={data !== null && data.fvg.zones.length === 0}
            empty="No unmitigated fair-value gaps in this window."
            className="dashboard-zones"
          >
            {data ? <ZonesCard data={data} /> : null}
          </Panel>

          <DataPanel
            data={data}
            loading={loading}
            error={error}
            stale={stale}
            className="dashboard-data"
          />

          <MarketFeed
            onSelect={(pair) => set("symbol", pair)}
            className="dashboard-market"
          />

          <AlertsFeed
            data={data}
            loading={loading}
            error={error}
            stale={stale}
            className="dashboard-alerts"
          />
        </div>

        <p className="mt-4 text-[10px] text-muted/80">
          Analysis is rule-based research context, not a prediction or financial advice.
        </p>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  note,
  tone,
  capitalize = false,
}: {
  label: string;
  value: string;
  note: string;
  tone?: string;
  capitalize?: boolean;
}) {
  return (
    <div className="summary-card">
      <span className="summary-label">{label}</span>
      <span className={`summary-value ${tone ?? ""} ${capitalize ? "capitalize" : ""}`}>
        {value}
      </span>
      <span className="summary-note">{note}</span>
    </div>
  );
}
