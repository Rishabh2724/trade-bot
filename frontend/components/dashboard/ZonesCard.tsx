import type { AnalysisResponse, FvgZone } from "@/lib/api";
import { formatPercent, formatPrice } from "@/lib/format";

/*
 * "Key SMC zones" — unmitigated fair-value gaps plus the nearest liquidity
 * on each side.
 *
 * Distance is computed here, not read from the payload. FvgZone.position /
 * distance / distance_percent are only ever populated by get_relevant_fvgs()
 * in backend/app/analysis/patterns.py, which nothing calls — the pipeline uses
 * get_active_fvgs(). Those three fields arrive null on every zone, so the
 * arithmetic has to happen client-side against market.current_price.
 */

interface Derived {
  zone: FvgZone;
  distancePercent: number | null;
  position: "above" | "below" | "inside" | null;
}

function derive(zone: FvgZone, price: number): Derived {
  if (!Number.isFinite(price) || price <= 0) {
    return { zone, distancePercent: null, position: null };
  }

  const midpoint = (zone.lower + zone.upper) / 2;

  return {
    zone,
    distancePercent: ((midpoint - price) / price) * 100,
    position:
      price > zone.upper ? "below" : price < zone.lower ? "above" : "inside",
  };
}

export default function ZonesCard({ data }: { data: AnalysisResponse }) {
  const price = data.market.current_price;

  // Nearest first — that is the one price can reach next.
  const zones = data.fvg.zones
    .map((zone) => derive(zone, price))
    .sort(
      (a, b) =>
        Math.abs(a.distancePercent ?? Infinity) -
        Math.abs(b.distancePercent ?? Infinity),
    )
    .slice(0, 4);

  const buySide = data.confluence.nearest_buy_side_liquidity;
  const sellSide = data.confluence.nearest_sell_side_liquidity;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[9px] font-semibold tracking-[0.1em] text-muted uppercase">
            Fair value gaps
          </span>
          <span className="font-mono text-[9px] text-muted">
            {data.fvg.active_count} active
          </span>
        </div>

        <ul className="zones-list">
          {zones.map(({ zone, distancePercent, position }, index) => (
            <li
              key={`${zone.formation_index ?? index}-${zone.lower}`}
              className="zone-row"
            >
              <span
                className={`zone-type ${
                  zone.type === "bullish" ? "demand" : "supply"
                }`}
              >
                {zone.type === "bullish" ? "Demand" : "Supply"}
              </span>
              <span className="zone-level">
                {formatPrice(zone.lower)} – {formatPrice(zone.upper)}
              </span>
              <span className="zone-distance">
                {position === "inside"
                  ? "In range"
                  : formatPercent(distancePercent, 1)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="liquidity-grid">
        <LiquidityCard
          label="Buy-side liquidity"
          side="buy"
          price={buySide ? formatPrice(buySide.price) : "—"}
          touches={buySide?.touches}
        />
        <LiquidityCard
          label="Sell-side liquidity"
          side="sell"
          price={sellSide ? formatPrice(sellSide.price) : "—"}
          touches={sellSide?.touches}
        />
      </div>
    </section>
  );
}

function LiquidityCard({
  label,
  side,
  price,
  touches,
}: {
  label: string;
  side: "buy" | "sell";
  price: string;
  touches?: number;
}) {
  return (
    <div className={`liquidity-card ${side}`}>
      <span className="liquidity-label">{label}</span>
      <span className="liquidity-price">{price}</span>
      <span className="liquidity-meta">
        {touches == null ? "No cluster detected" : `${touches} level touches`}
      </span>
    </div>
  );
}
