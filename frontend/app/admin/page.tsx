"use client";

// Admin dashboard shell. Hero slides: admin + super_admin. Users & roles:
// super_admin only (card hidden for plain admins; the API enforces both).

import Link from "next/link";
import { AdminGuard, AdminPageHeading, RoleBadge } from "@/components/AdminUi";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

function AdminDashboard() {
  const { t } = useI18n();
  const { user } = useAuth();
  if (!user) return null; // AdminGuard already handled loading/forbidden.

  const cards = [
    {
      href: "/admin/hero",
      glyph: "✦",
      title: t.adminHeroCardTitle,
      body: t.adminHeroCardBody,
    },
    {
      href: "/admin/operations",
      glyph: "⚖",
      title: t.admOpsCardTitle,
      body: t.admOpsCardBody,
    },
    ...(user.role === "super_admin"
      ? [
          {
            href: "/admin/users",
            glyph: "◎",
            title: t.adminUsersCardTitle,
            body: t.adminUsersCardBody,
          },
        ]
      : []),
  ];

  return (
    <div className="pb-4">
      <AdminPageHeading title={t.adminTitle} subtitle={t.adminSubtitle} />
      <p className="mt-5 flex flex-wrap items-center gap-2.5 text-sm font-semibold text-ink/75 dark:text-white/75">
        <span>
          {user.displayName} · {user.email}
        </span>
        <span aria-hidden="true" className="text-ink/35 dark:text-white/35">
          |
        </span>
        <span>{t.adminYourRole}:</span>
        <RoleBadge role={user.role} />
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {cards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="aks-card group relative overflow-hidden p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift hover:ring-1 hover:ring-ice/40"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 -top-6 select-none font-display text-[96px] font-extrabold leading-none text-ice/20 dark:text-ice/15"
            >
              {card.glyph}
            </span>
            <span className="relative block">
              <span className="font-display text-xl font-extrabold text-navy dark:text-white group-hover:text-ice-deep dark:group-hover:text-ice-bright">
                {card.title}
              </span>
              <span className="mt-2 block text-sm leading-relaxed text-ink/70 dark:text-white/70">
                {card.body}
              </span>
              <span className="mt-4 inline-block text-sm font-extrabold text-ice-deep dark:text-ice-bright">
                {`${t.adminOpen} →`}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <AdminGuard>
      <AdminDashboard />
    </AdminGuard>
  );
}
