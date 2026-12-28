import type { ReactNode } from "react";

interface PanelProps {
  title: string;
  /** Small right-aligned annotation, e.g. a count or a timestamp. */
  meta?: ReactNode;
  loading?: boolean;
  /** Shown instead of children — only when there is nothing to show. */
  error?: string | null;
  /** Shown alongside children — the data is real but the refetch failed. */
  stale?: string | null;
  /** Rendered when there is no error and no content to show. */
  empty?: string;
  isEmpty?: boolean;
  className?: string;
  bodyClassName?: string;
  children?: ReactNode;
}

/**
 * Titled panel frame. Owns loading / error / stale / empty so one failing
 * panel shows its own message instead of blanking the dashboard.
 */
export default function Panel({
  title,
  meta,
  loading = false,
  error = null,
  stale = null,
  empty = "No data.",
  isEmpty = false,
  className = "",
  bodyClassName = "",
  children,
}: PanelProps) {
  return (
    <section
      className={`surface-panel ${className}`}
    >
      <header className="panel-header">
        <h2 className="panel-title">{title}</h2>

        <span className="panel-meta">
          {stale ? (
            <span title={stale} className="text-amber-300">
              stale
            </span>
          ) : null}
          {meta}
        </span>
      </header>

      <div className={`panel-body ${bodyClassName}`}>
        {error ? (
          <p className="text-xs leading-relaxed text-danger">{error}</p>
        ) : loading ? (
          <Skeleton />
        ) : isEmpty ? (
          <p className="text-xs text-muted">{empty}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden>
      {[58, 82, 67].map((width, index) => (
        <div
          key={index}
          className="h-3 animate-pulse rounded bg-panel-2/80"
          style={{ width: `${width}%` }}
        />
      ))}
    </div>
  );
}
