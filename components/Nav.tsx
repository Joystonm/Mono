"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BuildingIcon, ClockIcon, RadarIcon, UsersIcon } from "./Icons";

export function Nav({ companyCount, runCount }: { companyCount: number; runCount?: number }) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const items = [
    { href: "/", label: "Research", icon: RadarIcon },
    { href: "/companies", label: "Companies", icon: BuildingIcon, count: companyCount },
    { href: "/contacts", label: "Contacts", icon: UsersIcon },
    { href: "/runs", label: "Runs", icon: ClockIcon, count: runCount },
  ];

  return (
    <nav className="nav-list">
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link key={item.href} href={item.href} className={`nav-item${active ? " active" : ""}`}>
            <Icon size={16} />
            <span>{item.label}</span>
            {typeof item.count === "number" ? (
              <span className="nav-count">{item.count}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
