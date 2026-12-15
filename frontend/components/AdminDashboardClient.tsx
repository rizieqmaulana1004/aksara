"use client";

import { useConfirm } from "@/components/ConfirmDialog";

// Admin console additions on /admin: platform dashboard (totals,
// daily series, report/dispute queues, links to operations/hero/
// users) plus coin events, content moderation, coin orders/refund,
// and the coin ledger — one section at a time via ?section=, inside
// the existing AdminShell. Permission split is honest: refund and
// the ledger are super-admin only in the UI, and any 403 from the
// API is surfaced as-is instead of hidden.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  formatCount,
  useI18n,
  type Dict,
  type UiLanguage,
} from "@/lib/i18n";
import { formatIdr, pickString, type ApiRecord } from "@/lib/apiShape";
import {
  AdminGuard,
  AdminShell,
  adminErrorMessage,
  type AdminSection,
} from "@/components/AdminUi";
import { coinStatusLabel } from "@/components/CoinsClient";
import { kindLabel } from "@/components/StudioUi";
import {
  ErrorBox,
  StatusBadge,
  SuccessBox,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/MarketplaceUi";
import {
  RATE_FIELDS,
  adminCoinLedger,
  adminCreateCoinPackage,
  adminGetFinance,
  adminGetPaymentConfig,
  adminGetRates,
  adminListCoinPackages,
  adminUpdateCoinPackage,
  adminUpdatePaymentConfig,
  adminUpdateRates,
  adminCreateCoinEvent,
  adminDeleteComment,
  adminListCoinEvents,
  adminListCoinOrders,
  adminListComments,
  adminListNovels,
  adminNovelRestore,
  adminNovelTakedown,
  adminRefundCoinOrder,
  adminUpdateCoinEvent,
  fetchAdminDashboard,
  type AdminCoinEvent,
  type AdminCoinOrder,
  type AdminComment,
  type AdminDashboard,
  type AdminNovel,
  type AdminCoinPackage,
  type AdminFinance,
  type AdminPaymentConfig,
  type AdminRates,
  type CoinEventInput,
  type CoinLedgerEntry,
  type RateField,
} from "@/lib/adminConsoleApi";

function formatDate(iso: string, lang: UiLanguage): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function isForbidden(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403;
}

function SectionError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  if (isForbidden(error)) {
    return (
      <p
        role="alert"
        className="mt-6 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.forbiddenSection"]}
      </p>
    );
  }
  if (error instanceof ApiError && error.status === 404) {
    return (
      <p
        role="alert"
        className="mt-6 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.apiUnavailable"].replace("{code}", `404 ${error.code}`)}
      </p>
    );
  }
  return (
    <ErrorBox
      message={`${t["admx.loadError"]} ${adminErrorMessage(t, error)}`}
      onRetry={onRetry}
    />
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <p className="border-t border-ice-deep/15 py-5 font-reader text-[17px] italic text-ink/60 dark:border-white/10 dark:text-white/60">
      {text}
    </p>
  );
}

function LoadingRows() {
  return (
    <div aria-busy="true" className="mt-5 grid gap-3">
      <div className="aks-skeleton h-16" />
      <div className="aks-skeleton h-16" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

const QUEUE_STATUS_KEYS: Record<string, keyof Dict> = {
  open: "admx.queueStatusOpen",
  pending: "admx.queueStatusPending",
  in_review: "admx.queueStatusInReview",
  reviewing: "admx.queueStatusInReview",
  resolved: "admx.queueStatusResolved",
  rejected: "admx.queueStatusRejected",
  escalated: "admx.queueStatusEscalated",
  closed: "admx.queueStatusClosed",
};

const QUEUE_REASON_KEYS: Record<string, keyof Dict> = {
  plagiarism: "admx.queueReasonPlagiarism",
  copyright: "admx.queueReasonCopyright",
  spam: "admx.queueReasonSpam",
  harassment: "admx.queueReasonHarassment",
  payment: "admx.queueReasonPayment",
  delivery: "admx.queueReasonDelivery",
  quality: "admx.queueReasonQuality",
  other: "admx.queueReasonOther",
};

function queueRowLabel(
  t: Dict,
  lang: UiLanguage,
  row: ApiRecord,
  kind: "reports" | "disputes",
): { title: string; meta: string } {
  const reasonRaw = pickString(row, "reason", "kind", "category");
  const reasonKey = QUEUE_REASON_KEYS[reasonRaw.toLowerCase()];
  const title =
    pickString(row, "title", "novel_title", "target_title") ||
    (reasonKey ? t[reasonKey] : reasonRaw) ||
    pickString(row, "id");
  const statusRaw = pickString(row, "status");
  const statusKey = QUEUE_STATUS_KEYS[statusRaw.toLowerCase()];
  const person = pickString(
    row,
    "reporter_name",
    "opened_by_name",
    "display_name",
  );
  const createdAt = pickString(row, "created_at");
  const meta = [
    statusKey ? t[statusKey] : statusRaw,
    person
      ? (kind === "reports"
          ? t["admx.queueReportedBy"]
          : t["admx.queueOpenedBy"]
        ).replace("{name}", person)
      : "",
    createdAt ? formatDate(createdAt, lang) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return { title, meta };
}

function DashboardSection() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const isOwner = user?.role === "super_admin";
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await fetchAdminDashboard());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <SectionError error={error} onRetry={() => void load()} />;
  if (!data) return <LoadingRows />;

  const totals: [string, number][] = [
    [t["admx.totalsUsers"], data.totals.users],
    [t["admx.totalsNovels"], data.totals.novels],
    [t["admx.totalsChapters"], data.totals.chapters],
    [t["admx.totalsCoinsCirculation"], data.totals.coinsInCirculation],
    // Revenue/order numbers are super-admin only.
    ...(isOwner
      ? [[t["admx.totalsOrdersPaid"], data.totals.ordersPaid] as [string, number]]
      : []),
    [t["admx.totalsEventsActive"], data.totals.eventsActive],
    [t["admx.totalsReportsOpen"], data.totals.reportsOpen],
    [t["admx.totalsDisputesOpen"], data.totals.disputesOpen],
  ];
  const series = data.series.slice(-14);
  const maxValue = Math.max(
    1,
    ...series.flatMap((day) => [day.signups, day.orders]),
  );

  const links: { href: string; title: string; body: string }[] = [
    {
      href: "/admin/operations?section=overview",
      title: t["admx.linkOperations"],
      body: t.admOverview,
    },
    {
      href: "/admin/hero",
      title: t.adminHeroCardTitle,
      body: t.adminHeroCardBody,
    },
    ...(isOwner
      ? [
          {
            href: "/admin/users",
            title: t.adminUsersCardTitle,
            body: t.adminUsersCardBody,
          },
        ]
      : []),
    {
      href: "/admin?section=coin-events",
      title: t["admx.navEvents"],
      body: t["admx.eventsSubtitle"],
    },
    {
      href: "/admin?section=moderation",
      title: t["admx.navModeration"],
      body: t["admx.moderationSubtitle"],
    },
    {
      href: "/admin?section=packages",
      title: t["admx.navPackages"],
      body: t["admx.packagesSubtitle"],
    },
    {
      href: "/admin?section=rates",
      title: t["admx.navRates"],
      body: t["admx.ratesSubtitle"],
    },
    {
      href: "/admin?section=payment",
      title: t["admx.navPayment"],
      body: t["admx.paymentSubtitle"],
    },
    ...(isOwner
      ? [
          {
            href: "/admin?section=finance",
            title: t["admx.navFinance"],
            body: t["admx.financeSubtitle"],
          },
          {
            href: "/admin?section=coin-orders",
            title: t["admx.navOrders"],
            body: t["admx.ordersSubtitle"],
          },
        ]
      : []),
  ];

  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {totals.map(([label, value]) => (
          <div key={label} className="aks-card min-w-0 p-4">
            <dt className="text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
              {label}
            </dt>
            <dd className="mt-1 break-words font-display text-2xl font-extrabold leading-tight text-navy dark:text-white">
              {formatCount(value, lang)}
            </dd>
          </div>
        ))}
      </dl>

      <section aria-label={t["admx.seriesTitle"]} className="mt-10">
        <h2 className="aks-section-title">{t["admx.seriesTitle"]}</h2>
        {series.length === 0 ? (
          <EmptyNote text={t["admx.seriesEmpty"]} />
        ) : (
          <>
            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-ink/65 dark:text-white/65">
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-ice-calm" />
                {t["admx.seriesSignups"]}
              </span>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-coin" />
                {t["admx.seriesOrders"]}
              </span>
            </p>
            <ul className="mt-4 divide-y divide-ice-deep/10 dark:divide-white/10">
              {series.map((day) => (
                <li
                  key={day.date}
                  className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 py-2 sm:grid-cols-[9rem_minmax(0,1fr)]"
                >
                  <span className="text-sm font-semibold text-ink/65 dark:text-white/65">
                    {formatDate(day.date, lang)}
                  </span>
                  <span className="grid gap-1">
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 rounded-sm bg-ice-calm"
                        style={{ width: `${(day.signups / maxValue) * 100}%` }}
                      />
                      <span className="text-sm font-bold text-ink dark:text-white">
                        {formatCount(day.signups, lang)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 rounded-sm bg-coin"
                        style={{ width: `${(day.orders / maxValue) * 100}%` }}
                      />
                      <span className="text-sm font-bold text-ink dark:text-white">
                        {formatCount(day.orders, lang)}
                      </span>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-label={t["admx.queuesTitle"]} className="mt-10">
        <h2 className="aks-section-title">{t["admx.queuesTitle"]}</h2>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          {(
            [
              [
                t["admx.queueReports"],
                data.queues.reports,
                "/admin/operations?section=reports",
                "reports",
              ],
              [
                t["admx.queueDisputes"],
                data.queues.disputes,
                "/admin/operations?section=disputes",
                "disputes",
              ],
            ] as const
          ).map(([label, rows, href, queueKind]) => (
            <div key={label}>
              <h3 className="font-display text-lg font-bold text-navy dark:text-white">
                <Link
                  href={href}
                  className="underline-offset-4 hover:text-ice-deep hover:underline dark:hover:text-ice-bright"
                >
                  {label}
                </Link>
              </h3>
              {rows.length === 0 ? (
                <EmptyNote text={t["admx.queueEmpty"]} />
              ) : (
                <ul className="mt-2 divide-y divide-ice-deep/10 dark:divide-white/10">
                  {rows.slice(0, 8).map((row, i) => {
                    const { title, meta } = queueRowLabel(t, lang, row, queueKind);
                    return (
                      <li key={pickString(row, "id") || i} className="py-2.5">
                        <p className="font-semibold text-ink dark:text-white">
                          {title}
                        </p>
                        {meta && (
                          <p className="text-[13px] font-medium text-ink/55 dark:text-white/55">
                            {meta}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      <section aria-label={t["admx.linksTitle"]} className="mt-10">
        <h2 className="aks-section-title">{t["admx.linksTitle"]}</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="aks-card aks-card-pad block transition hover:border-ice/60"
              >
                <span className="font-display text-lg font-bold text-navy dark:text-white">
                  {link.title}
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-ink/70 dark:text-white/70">
                  {link.body}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Coin events
// ---------------------------------------------------------------------------

const emptyEventForm: CoinEventInput = {
  title_id: "",
  title_en: "",
  description_id: "",
  description_en: "",
  type: "",
  target: 0,
  reward_coins: 0,
  ends_at: "",
  active: true,
};

function CoinEventsSection() {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const [events, setEvents] = useState<AdminCoinEvent[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<CoinEventInput>(emptyEventForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setEvents(await adminListCoinEvents());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const input: CoinEventInput = {
        ...form,
        ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : "",
      };
      if (editingId) await adminUpdateCoinEvent(editingId, input);
      else await adminCreateCoinEvent(input);
      setForm(emptyEventForm);
      setEditingId(null);
      setNotice(t["admx.eventSaved"]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function onToggleActive(event: AdminCoinEvent) {
    if (
      event.active &&
      !(await confirm(
        t["admx.eventConfirmDeactivate"].replace(
          "{title}",
          lang === "id" ? event.titleId : event.titleEn,
        ),
        { destructive: true },
      ))
    ) {
      return;
    }
    setBusyId(event.id);
    setNotice(null);
    try {
      await adminUpdateCoinEvent(event.id, { active: !event.active });
      setNotice(t["admx.actionDone"]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(event: AdminCoinEvent) {
    setEditingId(event.id);
    setForm({
      title_id: event.titleId,
      title_en: event.titleEn,
      description_id: event.descriptionId,
      description_en: event.descriptionEn,
      type: event.type,
      target: event.target,
      reward_coins: event.rewardCoins,
      ends_at: event.endsAt ? event.endsAt.slice(0, 16) : "",
      active: event.active,
    });
  }

  const textField = (
    label: string,
    key: "title_id" | "title_en" | "type",
    required = false,
  ) => (
    <div>
      <label className={labelClass} htmlFor={`event-${key}`}>
        {label}
      </label>
      <input
        id={`event-${key}`}
        className={inputClass}
        value={form[key]}
        required={required}
        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
      />
    </div>
  );

  return (
    <div>
      {notice && <SuccessBox message={notice} />}
      {error !== null && events === null ? (
        <SectionError error={error} onRetry={() => void load()} />
      ) : (
        <>
          {error !== null && (
            <SectionError error={error} onRetry={() => void load()} />
          )}
          <form
            onSubmit={onSubmit}
            className="aks-card aks-card-pad mt-2 grid gap-4"
          >
            <h2 className="font-display text-lg font-bold text-navy dark:text-white">
              {editingId ? `${t.adminEdit} Event` : t["admx.eventNew"]}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {textField(t["admx.eventTitleId"], "title_id", true)}
              {textField(t["admx.eventTitleEn"], "title_en", true)}
              <div>
                <label className={labelClass} htmlFor="event-description_id">
                  {t["admx.eventDescId"]}
                </label>
                <textarea
                  id="event-description_id"
                  className={`${inputClass} min-h-[80px] resize-y`}
                  value={form.description_id}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, description_id: e.target.value }))
                  }
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="event-description_en">
                  {t["admx.eventDescEn"]}
                </label>
                <textarea
                  id="event-description_en"
                  className={`${inputClass} min-h-[80px] resize-y`}
                  value={form.description_en}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, description_en: e.target.value }))
                  }
                />
              </div>
              {textField(t["admx.eventType"], "type", true)}
              <div>
                <label className={labelClass} htmlFor="event-target">
                  {t["admx.eventTarget"]}
                </label>
                <input
                  id="event-target"
                  type="number"
                  min={0}
                  className={inputClass}
                  value={form.target}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, target: Number(e.target.value) || 0 }))
                  }
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="event-reward">
                  {t["admx.eventReward"]}
                </label>
                <input
                  id="event-reward"
                  type="number"
                  min={0}
                  className={inputClass}
                  value={form.reward_coins}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      reward_coins: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="event-ends">
                  {t["admx.eventEndsAt"]}
                </label>
                <input
                  id="event-ends"
                  type="datetime-local"
                  className={inputClass}
                  value={form.ends_at}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, ends_at: e.target.value }))
                  }
                />
              </div>
            </div>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink/85 dark:text-white/85">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, active: e.target.checked }))
                }
                className="h-5 w-5 accent-ice-deep"
              />
              {t.adminActive}
            </label>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={saving} className={primaryButtonClass}>
                {saving ? t.submitting : t["admx.eventSave"]}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm(emptyEventForm);
                  }}
                  className={secondaryButtonClass}
                >
                  {t.cancel}
                </button>
              )}
            </div>
          </form>

          {events === null ? (
            <LoadingRows />
          ) : events.length === 0 ? (
            <EmptyNote text={t["admx.eventsEmpty"]} />
          ) : (
            <ul className="mt-6 divide-y divide-ice-deep/10 dark:divide-white/10">
              {events.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <strong className="text-ink dark:text-white">
                        {lang === "id" ? event.titleId : event.titleEn}
                      </strong>
                      <StatusBadge
                        label={event.active ? t.adminActive : t.adminInactive}
                        tone={event.active ? "green" : "muted"}
                      />
                    </span>
                    <span className="mt-0.5 block text-[13px] font-medium text-ink/55 dark:text-white/55">
                      {event.type} · {t["cn.eventReward"].replace("{coins}", formatCount(event.rewardCoins, lang))}
                      {event.target > 0 &&
                        ` · ${t["admx.eventTarget"]} ${formatCount(event.target, lang)}`}
                      {event.endsAt &&
                        ` · ${t["cn.eventEnds"].replace("{date}", formatDate(event.endsAt, lang))}`}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(event)}
                      className={`${secondaryButtonClass} aks-btn-sm`}
                    >
                      {t.adminEdit}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === event.id}
                      onClick={() => void onToggleActive(event)}
                      className={`${secondaryButtonClass} aks-btn-sm`}
                    >
                      {busyId === event.id
                        ? t.submitting
                        : event.active
                          ? t["admx.eventDeactivate"]
                          : t["admx.eventActivate"]}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Moderation
// ---------------------------------------------------------------------------

function ModerationSection() {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const [query, setQuery] = useState("");
  const [novels, setNovels] = useState<AdminNovel[] | null>(null);
  const [comments, setComments] = useState<AdminComment[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async (q: string) => {
    setError(null);
    const [novelResult, commentResult] = await Promise.allSettled([
      adminListNovels(q),
      adminListComments(),
    ]);
    if (novelResult.status === "fulfilled") setNovels(novelResult.value);
    else setError(novelResult.reason);
    if (commentResult.status === "fulfilled") setComments(commentResult.value);
    else if (novelResult.status === "fulfilled") setError(commentResult.reason);
  }, []);

  useEffect(() => {
    void load("");
  }, [load]);

  async function onNovelAction(novel: AdminNovel) {
    const confirmText = novel.takenDown
      ? t["admx.confirmRestore"]
      : t["admx.confirmTakedown"];
    if (!(await confirm(confirmText.replace("{title}", novel.title || novel.slug), { destructive: !novel.takenDown })))
      return;
    setBusyKey(`novel-${novel.slug}`);
    setNotice(null);
    try {
      if (novel.takenDown) await adminNovelRestore(novel.slug);
      else await adminNovelTakedown(novel.slug);
      setNotice(t["admx.actionDone"]);
      await load(query);
    } catch (err) {
      setError(err);
    } finally {
      setBusyKey(null);
    }
  }

  async function onDeleteComment(comment: AdminComment) {
    if (!(await confirm(t["admx.confirmDeleteComment"], { destructive: true }))) return;
    setBusyKey(`comment-${comment.id}`);
    setNotice(null);
    try {
      await adminDeleteComment(comment.id);
      setNotice(t["admx.deleted"]);
      setComments((prev) => (prev ?? []).filter((c) => c.id !== comment.id));
    } catch (err) {
      setError(err);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div>
      {notice && <SuccessBox message={notice} />}
      {error !== null && <SectionError error={error} onRetry={() => void load(query)} />}
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(query);
        }}
      >
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t["admx.novelSearchPlaceholder"]}
          aria-label={t["admx.novelSearchPlaceholder"]}
          className={inputClass}
        />
        <button type="submit" className={`${primaryButtonClass} shrink-0`}>
          {t.adminSearch}
        </button>
      </form>

      {novels === null && error === null ? (
        <LoadingRows />
      ) : novels && novels.length === 0 ? (
        <EmptyNote text={t["admx.novelsEmpty"]} />
      ) : novels ? (
        <ul className="mt-4 divide-y divide-ice-deep/10 dark:divide-white/10">
          {novels.map((novel) => (
            <li
              key={novel.slug}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5"
            >
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/novel/${encodeURIComponent(novel.slug)}`}
                    className="font-bold text-ink underline-offset-4 hover:text-ice-deep hover:underline dark:text-white dark:hover:text-ice-bright"
                  >
                    {novel.title || novel.slug}
                  </Link>
                  <StatusBadge
                    label={novel.takenDown ? t["admx.takenDown"] : t["admx.live"]}
                    tone={novel.takenDown ? "muted" : "green"}
                  />
                </span>
                <span className="mt-0.5 block text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {`${novel.slug}${novel.authorName ? ` · ${t["admx.author"]}: ${novel.authorName}` : ""}`}
                </span>
              </span>
              <button
                type="button"
                disabled={busyKey === `novel-${novel.slug}`}
                onClick={() => void onNovelAction(novel)}
                className={`${novel.takenDown ? secondaryButtonClass : "aks-btn-danger"} aks-btn-sm`}
              >
                {busyKey === `novel-${novel.slug}`
                  ? t.submitting
                  : novel.takenDown
                    ? t["admx.restore"]
                    : t["admx.takedown"]}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <h2 className="aks-section-title mt-10">{t["admx.commentsTitle"]}</h2>
      {comments === null && error === null ? (
        <LoadingRows />
      ) : comments && comments.length === 0 ? (
        <EmptyNote text={t["admx.commentsEmpty"]} />
      ) : comments ? (
        <ul className="mt-3 divide-y divide-ice-deep/10 dark:divide-white/10">
          {comments.map((comment) => (
            <li
              key={comment.id}
              className="flex flex-wrap items-start justify-between gap-3 py-3.5"
            >
              <span className="min-w-0 flex-1">
                <span className="block leading-relaxed text-ink/90 dark:text-white/90">
                  {comment.body}
                </span>
                <span className="mt-0.5 block text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {`${comment.authorName}${comment.novelTitle ? ` · ${comment.novelTitle}` : ""} · ${formatDate(comment.createdAt, lang)}`}
                </span>
              </span>
              <button
                type="button"
                disabled={busyKey === `comment-${comment.id}`}
                onClick={() => void onDeleteComment(comment)}
                className="aks-btn-danger aks-btn-sm"
              >
                {busyKey === `comment-${comment.id}`
                  ? t.submitting
                  : t.deleteComment}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Coin orders + refund
// ---------------------------------------------------------------------------

function CoinOrdersSection() {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const { user } = useAuth();
  const isOwner = user?.role === "super_admin";
  const [orders, setOrders] = useState<AdminCoinOrder[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setOrders(await adminListCoinOrders());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    // Orders/revenue are super-admin only: plain admins never even
    // fetch the list.
    if (isOwner) void load();
  }, [isOwner, load]);

  async function onRefund(order: AdminCoinOrder) {
    if (!(await confirm(t["admx.confirmRefund"].replace("{id}", order.id), { destructive: true })))
      return;
    setBusyId(order.id);
    setNotice(null);
    try {
      await adminRefundCoinOrder(order.id);
      setNotice(t["admx.refunded"]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  if (!isOwner) {
    return (
      <p
        role="note"
        className="mt-2 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.superOnlyNote"]}
      </p>
    );
  }

  return (
    <div>
      {notice && <SuccessBox message={notice} />}
      {error !== null && orders === null ? (
        <SectionError error={error} onRetry={() => void load()} />
      ) : orders === null ? (
        <LoadingRows />
      ) : orders.length === 0 ? (
        <EmptyNote text={t["admx.ordersEmpty"]} />
      ) : (
        <>
          {error !== null && (
            <SectionError error={error} onRetry={() => void load()} />
          )}
          <ul className="mt-4 divide-y divide-ice-deep/10 dark:divide-white/10">
            {orders.map((order) => (
              <li
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-ink dark:text-white">
                    {`${formatCount(order.coins, lang)} ${t.coins} · ${formatIdr(order.priceIdr, lang)}`}
                  </span>
                  <span className="mt-0.5 block text-[13px] font-medium text-ink/55 dark:text-white/55">
                    {`${t["cn.orderId"].replace("{id}", order.id)}${order.userName ? ` · ${order.userName}` : ""}${order.provider ? ` · ${order.provider}` : ""} · ${formatDate(order.createdAt, lang)}`}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <StatusBadge
                    label={coinStatusLabel(t, order.status)}
                    tone={order.status === "paid" ? "green" : "muted"}
                  />
                  {isOwner && order.status === "paid" && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void onRefund(order)}
                      className="aks-btn-danger aks-btn-sm"
                    >
                      {busyId === order.id ? t.submitting : t["admx.refund"]}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ledger (super admin)
// ---------------------------------------------------------------------------

const LEDGER_KINDS = [
  "checkin",
  "read_reward",
  "purchase",
  "unlock_spend",
  "refund",
  "adjustment",
  "penalty",
  "escrow_hold",
  "escrow_release",
  "escrow_refund",
  "revenue_share",
  "platform_fee",
  "retainer",
] as const;

function LedgerSection() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const isOwner = user?.role === "super_admin";
  const [kind, setKind] = useState("");
  const [entries, setEntries] = useState<CoinLedgerEntry[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async (kindFilter: string) => {
    setError(null);
    try {
      setEntries(await adminCoinLedger(kindFilter.trim()));
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    if (isOwner) void load("");
  }, [isOwner, load]);

  if (!isOwner) {
    return (
      <p
        role="note"
        className="mt-2 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.superOnlyNote"]}
      </p>
    );
  }

  return (
    <div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(kind);
        }}
      >
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label={t["admx.ledgerKind"]}
          className={inputClass}
        >
          <option value="">{t["admx.ledgerKindAll"]}</option>
          {LEDGER_KINDS.map((ledgerKind) => (
            <option key={ledgerKind} value={ledgerKind}>
              {kindLabel(t, ledgerKind, lang)}
            </option>
          ))}
        </select>
        <button type="submit" className={`${primaryButtonClass} shrink-0`}>
          {t.adminSearch}
        </button>
      </form>
      {error !== null ? (
        <SectionError error={error} onRetry={() => void load(kind)} />
      ) : entries === null ? (
        <LoadingRows />
      ) : entries.length === 0 ? (
        <EmptyNote text={t["admx.ledgerEmpty"]} />
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-ice-deep/15 text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:border-white/10 dark:text-white/55">
                <th className="py-2.5 pr-4">{t["admx.ledgerWhen"]}</th>
                <th className="py-2.5 pr-4">{t["admx.ledgerUser"]}</th>
                <th className="py-2.5 pr-4">{t["admx.ledgerKind"]}</th>
                <th className="py-2.5 text-right">{t["admx.ledgerAmount"]}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ice-deep/10 dark:divide-white/10">
              {entries.map((entry) => (
                <tr key={entry.id || `${entry.createdAt}-${kindLabel(t, entry.kind, lang)}`}>
                  <td className="py-2.5 pr-4 font-medium text-ink/70 dark:text-white/70">
                    {formatDate(entry.createdAt, lang)}
                  </td>
                  <td className="py-2.5 pr-4 font-semibold text-ink dark:text-white">
                    {entry.userName || "—"}
                    {entry.reason && (
                      <span className="block text-[13px] font-medium text-ink/55 dark:text-white/55">
                        {entry.reason}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-ink/70 dark:text-white/70">
                    {entry.kind}
                  </td>
                  <td
                    className={`py-2.5 text-right font-display font-extrabold ${
                      entry.amount < 0
                        ? "text-danger dark:text-danger-bright"
                        : "text-ice-deep dark:text-ice-bright"
                    }`}
                  >
                    {entry.amount > 0 ? "+" : ""}
                    {formatCount(entry.amount, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Package pricing
// ---------------------------------------------------------------------------

function PackagesSection() {
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const [packages, setPackages] = useState<AdminCoinPackage[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ coins: 0, bonusCoins: 0, priceIdr: 0, active: true });
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setPackages(await adminListCoinPackages());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const input = {
        coins: form.coins,
        bonus_coins: form.bonusCoins,
        price_idr: form.priceIdr,
        active: form.active,
      };
      if (editingId) await adminUpdateCoinPackage(editingId, input);
      else await adminCreateCoinPackage(input);
      setEditingId(null);
      setForm({ coins: 0, bonusCoins: 0, priceIdr: 0, active: true });
      setNotice(t["admx.packageSaved"]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function onToggleActive(pkg: AdminCoinPackage) {
    if (
      pkg.active &&
      !(await confirm(
        t["admx.packageConfirmDeactivate"].replace(
          "{coins}",
          formatCount(pkg.coins, lang),
        ),
        { destructive: true },
      ))
    ) {
      return;
    }
    setBusyId(pkg.id);
    setNotice(null);
    try {
      await adminUpdateCoinPackage(pkg.id, { active: !pkg.active });
      setNotice(t["admx.actionDone"]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  const numberField = (
    label: string,
    key: "coins" | "bonusCoins" | "priceIdr",
  ) => (
    <div>
      <label className={labelClass} htmlFor={`package-${key}`}>
        {label}
      </label>
      <input
        id={`package-${key}`}
        type="number"
        min={0}
        required={key !== "bonusCoins"}
        className={inputClass}
        value={form[key]}
        onChange={(e) =>
          setForm((prev) => ({ ...prev, [key]: Number(e.target.value) || 0 }))
        }
      />
    </div>
  );

  if (error !== null && packages === null) {
    return <SectionError error={error} onRetry={() => void load()} />;
  }
  return (
    <div>
      {notice && <SuccessBox message={notice} />}
      {error !== null && (
        <SectionError error={error} onRetry={() => void load()} />
      )}
      <form onSubmit={onSubmit} className="aks-card aks-card-pad mt-2 grid gap-4">
        <h2 className="font-display text-lg font-bold text-navy dark:text-white">
          {editingId ? `${t.adminEdit} — ${t["admx.navPackages"]}` : t["admx.packageNew"]}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {numberField(t["admx.packageCoins"], "coins")}
          {numberField(t["admx.packageBonus"], "bonusCoins")}
          {numberField(t["admx.packagePrice"], "priceIdr")}
        </div>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink/85 dark:text-white/85">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, active: e.target.checked }))
            }
            className="h-5 w-5 accent-ice-deep"
          />
          {t.adminActive}
        </label>
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? t.submitting : t["admx.packageSave"]}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm({ coins: 0, bonusCoins: 0, priceIdr: 0, active: true });
              }}
              className={secondaryButtonClass}
            >
              {t.cancel}
            </button>
          )}
        </div>
      </form>

      {packages === null ? (
        <LoadingRows />
      ) : packages.length === 0 ? (
        <EmptyNote text={t["admx.packagesEmpty"]} />
      ) : (
        <ul className="mt-6 divide-y divide-ice-deep/10 dark:divide-white/10">
          {packages.map((pkg) => (
            <li
              key={pkg.id}
              className="flex flex-wrap items-center justify-between gap-3 py-4"
            >
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-ink dark:text-white">
                    {`${formatCount(pkg.coins, lang)} ${t.coins}`}
                  </strong>
                  <StatusBadge
                    label={pkg.active ? t.adminActive : t.adminInactive}
                    tone={pkg.active ? "green" : "muted"}
                  />
                </span>
                <span className="mt-0.5 block text-[13px] font-medium text-ink/55 dark:text-white/55">
                  {[
                    formatIdr(pkg.priceIdr, lang),
                    pkg.bonusCoins > 0
                      ? t["cn.bonus"].replace(
                          "{coins}",
                          formatCount(pkg.bonusCoins, lang),
                        )
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(pkg.id);
                    setForm({
                      coins: pkg.coins,
                      bonusCoins: pkg.bonusCoins,
                      priceIdr: pkg.priceIdr,
                      active: pkg.active,
                    });
                  }}
                  className={`${secondaryButtonClass} aks-btn-sm`}
                >
                  {t.adminEdit}
                </button>
                <button
                  type="button"
                  disabled={busyId === pkg.id}
                  onClick={() => void onToggleActive(pkg)}
                  className={`${secondaryButtonClass} aks-btn-sm`}
                >
                  {busyId === pkg.id
                    ? t.submitting
                    : pkg.active
                      ? t["admx.eventDeactivate"]
                      : t["admx.eventActivate"]}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rates & fees
// ---------------------------------------------------------------------------

const RATE_LABEL_KEYS: Record<RateField, keyof Dict> = {
  platform_fee_percent: "admx.ratePlatformFee",
  unlock_cost_coins: "admx.rateUnlockCost",
  checkin_reward_coins: "admx.rateCheckin",
  reading_reward_coins: "admx.rateReadingReward",
  reading_daily_cap_coins: "admx.rateReadingDailyCap",
  referral_inviter_coins: "admx.rateReferralInviter",
  referral_invitee_coins: "admx.rateReferralInvitee",
};

function RatesSection() {
  const { t } = useI18n();
  const [rates, setRates] = useState<AdminRates | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRates(await adminGetRates());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rates) return;
    setSaving(true);
    setNotice(null);
    try {
      await adminUpdateRates(rates);
      setNotice(t["admx.ratesSaved"]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  if (error !== null && rates === null) {
    return <SectionError error={error} onRetry={() => void load()} />;
  }
  if (rates === null) return <LoadingRows />;
  const fields = RATE_FIELDS.filter((field) => rates[field] !== undefined);
  return (
    <div>
      {notice && <SuccessBox message={notice} />}
      {error !== null && (
        <SectionError error={error} onRetry={() => void load()} />
      )}
      {fields.length === 0 ? (
        <EmptyNote text={t["admx.ratesEmpty"]} />
      ) : (
        <form onSubmit={onSubmit} className="aks-card aks-card-pad mt-2 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => (
              <div key={field}>
                <label className={labelClass} htmlFor={`rate-${field}`}>
                  {t[RATE_LABEL_KEYS[field]]}
                </label>
                <input
                  id={`rate-${field}`}
                  type="number"
                  min={0}
                  max={field === "platform_fee_percent" ? 100 : undefined}
                  className={inputClass}
                  value={rates[field] ?? 0}
                  onChange={(e) =>
                    setRates((prev) => ({
                      ...(prev ?? {}),
                      [field]: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
            ))}
          </div>
          <div>
            <button type="submit" disabled={saving} className={primaryButtonClass}>
              {saving ? t.submitting : t["admx.ratesSave"]}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Payment configuration
// ---------------------------------------------------------------------------

function PaymentSection() {
  const { t } = useI18n();
  const confirm = useConfirm();
  const [config, setConfig] = useState<AdminPaymentConfig | null>(null);
  const [form, setForm] = useState({ provider: "", mode: "sandbox", clientKey: "", serverKey: "" });
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const loaded = await adminGetPaymentConfig();
      setConfig(loaded);
      setForm({
        provider: loaded.provider,
        mode: loaded.mode === "live" ? "live" : "sandbox",
        clientKey: loaded.clientKey,
        serverKey: "",
      });
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (
      form.mode === "live" &&
      config?.mode !== "live" &&
      !(await confirm(t["admx.paymentConfirmLive"], { destructive: true }))
    ) {
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await adminUpdatePaymentConfig({
        provider: form.provider.trim(),
        mode: form.mode,
        client_key: form.clientKey.trim(),
        ...(form.serverKey.trim()
          ? { server_key: form.serverKey.trim() }
          : {}),
      });
      setNotice(t["admx.paymentSaved"]);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  if (error !== null && config === null) {
    return <SectionError error={error} onRetry={() => void load()} />;
  }
  if (config === null) return <LoadingRows />;
  return (
    <div>
      {notice && <SuccessBox message={notice} />}
      {error !== null && (
        <SectionError error={error} onRetry={() => void load()} />
      )}
      <form onSubmit={onSubmit} className="aks-card aks-card-pad mt-2 grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="payment-provider">
              {t["admx.paymentProvider"]}
            </label>
            <input
              id="payment-provider"
              className={inputClass}
              value={form.provider}
              placeholder="midtrans"
              onChange={(e) =>
                setForm((prev) => ({ ...prev, provider: e.target.value }))
              }
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="payment-mode">
              {t["admx.paymentMode"]}
            </label>
            <select
              id="payment-mode"
              className={inputClass}
              value={form.mode}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, mode: e.target.value }))
              }
            >
              <option value="sandbox">{t["admx.paymentModeSandbox"]}</option>
              <option value="live">{t["admx.paymentModeLive"]}</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="payment-client-key">
              {t["admx.paymentClientKey"]}
            </label>
            <input
              id="payment-client-key"
              className={inputClass}
              value={form.clientKey}
              autoComplete="off"
              onChange={(e) =>
                setForm((prev) => ({ ...prev, clientKey: e.target.value }))
              }
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="payment-server-key">
              {t["admx.paymentServerKey"]}
            </label>
            <input
              id="payment-server-key"
              type="password"
              className={inputClass}
              value={form.serverKey}
              autoComplete="new-password"
              placeholder={config.serverKeyConfigured ? "••••••••" : ""}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, serverKey: e.target.value }))
              }
            />
            <p className="mt-1 text-[13px] font-medium text-ink/55 dark:text-white/55">
              {t["admx.paymentServerKeyHint"]}
            </p>
          </div>
        </div>
        <div>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? t.submitting : t["admx.paymentSave"]}
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Finance (super admin)
// ---------------------------------------------------------------------------

function FinanceSection() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const isOwner = user?.role === "super_admin";
  const [finance, setFinance] = useState<AdminFinance | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setFinance(await adminGetFinance());
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    if (isOwner) void load();
  }, [isOwner, load]);

  if (!isOwner) {
    return (
      <p
        role="note"
        className="mt-2 rounded-lg border border-coin/40 bg-coin-soft px-4 py-3 font-semibold text-ink dark:border-coin-bright/40 dark:bg-coin/10 dark:text-coin-bright"
      >
        {t["admx.superOnlyNote"]}
      </p>
    );
  }
  if (error !== null && finance === null) {
    return <SectionError error={error} onRetry={() => void load()} />;
  }
  if (finance === null) return <LoadingRows />;
  const cards: [string, string][] = [
    ...(finance.revenueIdr !== null
      ? [[t["admx.financeRevenue"], formatIdr(finance.revenueIdr, lang)] as [string, string]]
      : []),
    ...(finance.ordersPaid !== null
      ? [[t["admx.financeOrdersPaid"], formatCount(finance.ordersPaid, lang)] as [string, string]]
      : []),
    ...(finance.refunds !== null
      ? [[t["admx.financeRefunds"], formatCount(finance.refunds, lang)] as [string, string]]
      : []),
    ...(finance.coinsSold !== null
      ? [[t["admx.financeCoinsSold"], formatCount(finance.coinsSold, lang)] as [string, string]]
      : []),
  ];
  return (
    <div>
      {error !== null && (
        <SectionError error={error} onRetry={() => void load()} />
      )}
      {cards.length === 0 ? (
        <EmptyNote text={t["admx.financeEmpty"]} />
      ) : (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map(([label, value]) => (
            <div key={label} className="aks-card min-w-0 p-4">
              <dt className="text-xs font-extrabold uppercase tracking-wide text-ink/55 dark:text-white/55">
                {label}
              </dt>
              <dd className="mt-1 break-words font-display text-2xl font-extrabold leading-tight text-navy dark:text-white">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-6 flex flex-wrap gap-3">
        <Link href="/admin?section=coin-orders" className={secondaryButtonClass}>
          {t["admx.navOrders"]}
        </Link>
        <Link href="/admin?section=ledger" className={secondaryButtonClass}>
          {t["admx.navLedger"]}
        </Link>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shell wiring
// ---------------------------------------------------------------------------

const SECTIONS: Record<
  string,
  { section: AdminSection; titleKey: string; subtitleKey: string }
> = {
  dashboard: {
    section: "dashboard",
    titleKey: "admx.dashboard",
    subtitleKey: "admx.dashboardSubtitle",
  },
  "coin-events": {
    section: "coin-events",
    titleKey: "admx.eventsTitle",
    subtitleKey: "admx.eventsSubtitle",
  },
  moderation: {
    section: "moderation",
    titleKey: "admx.moderationTitle",
    subtitleKey: "admx.moderationSubtitle",
  },
  "coin-orders": {
    section: "coin-orders",
    titleKey: "admx.ordersTitle",
    subtitleKey: "admx.ordersSubtitle",
  },
  ledger: {
    section: "ledger",
    titleKey: "admx.ledgerTitle",
    subtitleKey: "admx.ledgerSubtitle",
  },
  packages: {
    section: "packages",
    titleKey: "admx.packagesTitle",
    subtitleKey: "admx.packagesSubtitle",
  },
  rates: {
    section: "rates",
    titleKey: "admx.ratesTitle",
    subtitleKey: "admx.ratesSubtitle",
  },
  payment: {
    section: "payment",
    titleKey: "admx.paymentTitle",
    subtitleKey: "admx.paymentSubtitle",
  },
  finance: {
    section: "finance",
    titleKey: "admx.financeTitle",
    subtitleKey: "admx.financeSubtitle",
  },
};

function AdminConsoleInner() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const key = searchParams.get("section") ?? "dashboard";
  const config = SECTIONS[key] ?? SECTIONS.dashboard;
  const title = t[config.titleKey as keyof typeof t];
  const subtitle = t[config.subtitleKey as keyof typeof t];
  return (
    <AdminShell active={config.section} title={title} subtitle={subtitle}>
      {config.section === "dashboard" && <DashboardSection />}
      {config.section === "coin-events" && <CoinEventsSection />}
      {config.section === "moderation" && <ModerationSection />}
      {config.section === "coin-orders" && <CoinOrdersSection />}
      {config.section === "ledger" && <LedgerSection />}
      {config.section === "packages" && <PackagesSection />}
      {config.section === "rates" && <RatesSection />}
      {config.section === "payment" && <PaymentSection />}
      {config.section === "finance" && <FinanceSection />}
    </AdminShell>
  );
}

export function AdminDashboardClient() {
  return (
    <AdminGuard>
      <Suspense fallback={<LoadingRows />}>
        <AdminConsoleInner />
      </Suspense>
    </AdminGuard>
  );
}
