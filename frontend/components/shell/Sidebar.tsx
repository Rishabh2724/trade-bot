"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { label: "Market overview", href: "/", icon: "overview" },
  { label: "Research assistant", href: "/chat", icon: "assistant" },
] as const;

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Main navigation" className="sidebar">
      <p className="sidebar-caption">Workspace</p>

      {NAV.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className="sidebar-link"
            title={item.label}
          >
            <NavGlyph name={item.icon} />
            <span className="sidebar-link-label">{item.label}</span>
          </Link>
        );
      })}

      <div className="sidebar-status">
        <span className="status-dot" />
        <span className="sidebar-status-label">Market data workspace</span>
      </div>
    </nav>
  );
}

function NavGlyph({ name }: { name: "overview" | "assistant" }) {
  if (name === "overview") {
    return (
      <svg aria-hidden viewBox="0 0 20 20" width="17" height="17" fill="none">
        <rect
          x="2.75"
          y="2.75"
          width="6"
          height="6"
          rx="1.25"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <rect
          x="11.25"
          y="2.75"
          width="6"
          height="6"
          rx="1.25"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <rect
          x="2.75"
          y="11.25"
          width="6"
          height="6"
          rx="1.25"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <rect
          x="11.25"
          y="11.25"
          width="6"
          height="6"
          rx="1.25"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </svg>
    );
  }

  return (
    <svg aria-hidden viewBox="0 0 20 20" width="17" height="17" fill="none">
      <path
        d="M10 2.75c-4.02 0-7.25 2.7-7.25 6.04 0 1.78.93 3.37 2.42 4.47l-.52 3.99 3.87-2.42c.48.09.97.14 1.48.14 4.02 0 7.25-2.7 7.25-6.04S14.02 2.75 10 2.75Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M6.5 9.1h.01m3.49 0h.01m3.49 0h.01"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
