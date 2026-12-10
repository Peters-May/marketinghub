import type { PrCoverageReport, PrCoverageReportItem } from "@/lib/types";
import {
  formatCoverageDate,
  formatCoverageMetric,
  getCoverageHighlights,
  getCoverageReportDateRange,
  groupCoverageReportItemsByChannel,
  summarizeCoverageByChannel,
  summarizeCoverageByMonth,
  summarizeCoverageReportItems,
  summarizeTopOutlets,
} from "@/lib/pr/coverage-report";
import {
  coverageChannelLabel,
  resolveCoverageChannel,
} from "@/lib/pr/coverage-channel";
import { CoveragePrintButton } from "@/components/pr/CoveragePrintButton";

function outletInitials(outlet: string, title: string): string {
  const source = (outlet || title || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatItemMetrics(item: PrCoverageReportItem): { label: string; value: string }[] {
  const pills: { label: string; value: string }[] = [];
  if (item.estimated_views != null) {
    pills.push({ label: "Est. views", value: formatCoverageMetric(item.estimated_views) });
  }
  if (item.audience != null) {
    pills.push({ label: "Audience", value: formatCoverageMetric(item.audience) });
  }
  if (item.domain_authority != null) {
    pills.push({ label: "DA", value: String(item.domain_authority) });
  }
  return pills;
}

export function CoverageBookView({
  report,
  compact = false,
  showNav = false,
}: {
  report: PrCoverageReport;
  compact?: boolean;
  showNav?: boolean;
}) {
  const items = [...report.items].sort((a, b) => a.sort_order - b.sort_order);
  const metrics = summarizeCoverageReportItems(items);
  const sections = groupCoverageReportItemsByChannel(items);
  const dateRange = getCoverageReportDateRange(items);
  const highlights = getCoverageHighlights(items, 3);
  const channelMix = summarizeCoverageByChannel(items);
  const monthly = summarizeCoverageByMonth(items);
  const topOutlets = summarizeTopOutlets(items, 5);
  const maxMonthCount = Math.max(1, ...monthly.map((m) => m.count));

  const collagePool = items.filter((item) => item.screenshot_url);
  const collage = (collagePool.length >= 3 ? collagePool : items).slice(0, 5);
  const generatedDate = formatCoverageDate(report.updated_at);

  const showHighlights = highlights.items.length > 0;
  const showBreakdowns = items.length > 0 && (channelMix.length > 0 || topOutlets.length > 0);

  return (
    <article
      className={`coverage-book bg-white text-[#0B2545] ${
        compact ? "text-sm" : ""
      }`}
    >
      {/* Editorial Hero Cover */}
      <header
        id="overview"
        className="relative overflow-hidden bg-gradient-to-br from-[#071A2E] via-[#0B2545] to-[#1B3A5B] px-6 pb-20 pt-10 text-white md:px-10 md:pb-24 md:pt-14 print:bg-[#0B2545] print:pb-12 print:pt-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#007DC5]/15 blur-3xl print:hidden"
        />
        <div className="relative mx-auto max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
            <div className="flex items-center gap-2.5">
              <span className="inline-block h-2 w-2 rounded-full bg-[#007DC5]" />
              <p className="text-xs font-medium uppercase tracking-[0.22em] text-white/80">
                Peters &amp; May · Media Coverage
              </p>
            </div>
            {dateRange ? (
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/85">
                {dateRange}
              </span>
            ) : null}
          </div>

          <div
            className={`mt-8 grid items-center gap-8 ${
              compact ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]"
            }`}
          >
            <div>
              <h1
                className={`font-display font-semibold tracking-tight text-white ${
                  compact
                    ? "text-2xl leading-tight"
                    : "text-3xl leading-[1.08] md:text-5xl"
                }`}
              >
                {report.title}
              </h1>
              {report.summary ? (
                <p
                  className={`mt-4 max-w-2xl leading-relaxed text-white/80 ${
                    compact ? "text-sm" : "text-base md:text-lg"
                  }`}
                >
                  {report.summary}
                </p>
              ) : null}
              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-white/70">
                <span>
                  <strong className="font-semibold text-white">
                    {metrics.pieces}
                  </strong>{" "}
                  {metrics.pieces === 1 ? "clipping" : "clippings"}
                </span>
                {metrics.estimatedViews != null ? (
                  <span>
                    <strong className="font-semibold text-white">
                      {formatCoverageMetric(metrics.estimatedViews)}
                    </strong>{" "}
                    estimated views
                  </span>
                ) : null}
                {sections.length > 0 ? (
                  <span>
                    <strong className="font-semibold text-white">
                      {sections.length}
                    </strong>{" "}
                    {sections.length === 1 ? "channel" : "channels"}
                  </span>
                ) : null}
              </div>
            </div>

            {/* Asymmetric Media Mosaic */}
            {collage.length > 0 ? (
              <div
                className={`grid gap-2.5 ${
                  compact
                    ? "grid-cols-3"
                    : "grid-cols-2 sm:grid-cols-3"
                }`}
              >
                {collage.map((item, index) => (
                  <div
                    key={`${item.coverage_id}-${index}`}
                    className={`group relative overflow-hidden rounded-xl bg-white/10 shadow-lg ring-1 ring-white/15 ${
                      index === 0 && !compact ? "sm:col-span-2 sm:row-span-2" : ""
                    }`}
                  >
                    {item.screenshot_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.screenshot_url}
                        alt={item.title}
                        className={`w-full object-cover ${
                          compact
                            ? "h-20"
                            : index === 0
                              ? "h-48 sm:h-full sm:min-h-[13.5rem]"
                              : "h-24 sm:h-[6.4rem]"
                        }`}
                      />
                    ) : (
                      <div
                        className={`flex flex-col items-center justify-center bg-[#1B3A5B]/90 px-3 text-center ${
                          compact
                            ? "h-20"
                            : index === 0
                              ? "h-48 sm:h-full sm:min-h-[13.5rem]"
                              : "h-24 sm:h-[6.4rem]"
                        }`}
                      >
                        <span className="font-display text-xl font-semibold text-white/90">
                          {outletInitials(item.outlet, item.title)}
                        </span>
                        <span className="mt-1 line-clamp-1 text-[11px] text-white/65">
                          {item.outlet || "Coverage"}
                        </span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#071A2E]/85 via-[#071A2E]/30 to-transparent px-2.5 pb-2 pt-5">
                      <p className="truncate text-[11px] font-medium text-white/90">
                        {item.outlet || item.title}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Sticky Section Navigation (full share view only) */}
      {showNav && !compact ? (
        <nav
          aria-label="Report sections"
          className="sticky top-0 z-30 border-b border-[#0B2545]/10 bg-white/90 backdrop-blur-md print:hidden"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3 md:px-10">
            <div className="flex items-center gap-1 overflow-x-auto text-xs font-medium text-[#1B3A5B]">
              <a
                href="#overview"
                className="whitespace-nowrap rounded-full px-3 py-1.5 transition hover:bg-[#E3E6E9]/60 hover:text-[#0B2545]"
              >
                Overview
              </a>
              {showHighlights ? (
                <a
                  href="#highlights"
                  className="whitespace-nowrap rounded-full px-3 py-1.5 transition hover:bg-[#E3E6E9]/60 hover:text-[#0B2545]"
                >
                  Highlights
                </a>
              ) : null}
              {showBreakdowns ? (
                <a
                  href="#metrics"
                  className="whitespace-nowrap rounded-full px-3 py-1.5 transition hover:bg-[#E3E6E9]/60 hover:text-[#0B2545]"
                >
                  Key metrics
                </a>
              ) : null}
              {sections.map((section) => (
                <a
                  key={section.channel}
                  href={`#channel-${section.channel}`}
                  className="whitespace-nowrap rounded-full px-3 py-1.5 transition hover:bg-[#E3E6E9]/60 hover:text-[#0B2545]"
                >
                  {section.label} ({section.items.length})
                </a>
              ))}
            </div>
            <div className="shrink-0">
              <CoveragePrintButton />
            </div>
          </div>
        </nav>
      ) : null}

      {/* Executive KPI Strip */}
      <section className="-mt-10 px-6 md:px-10 print:mt-6">
        <div className="mx-auto grid max-w-6xl gap-3 rounded-2xl border border-[#0B2545]/10 bg-white p-4 shadow-lg shadow-[#0B2545]/5 sm:grid-cols-2 lg:grid-cols-4 print:shadow-none">
          {[
            {
              value: String(metrics.pieces),
              label: "Pieces of coverage",
              hint: "Online, print, broadcast and social clips",
            },
            {
              value: formatCoverageMetric(metrics.estimatedViews),
              label: "Estimated views",
              hint: "Combined estimated views across clips",
            },
            {
              value: formatCoverageMetric(metrics.audience),
              label: "Combined audience",
              hint: "Publication reach figures recorded",
            },
            {
              value:
                metrics.avgDomainAuthority == null
                  ? "—"
                  : String(metrics.avgDomainAuthority),
              label: "Avg. domain authority",
              hint: "Mean authority score across online clips",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="break-inside-avoid rounded-xl bg-[#E3E6E9]/35 px-4 py-3.5"
            >
              <div className="h-0.5 w-8 rounded-full bg-[#007DC5]" />
              <div className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-[#0B2545]">
                {stat.value}
              </div>
              <div className="mt-1 text-sm font-medium text-[#0B2545]">
                {stat.label}
              </div>
              <p className="mt-0.5 text-xs text-[#1B3A5B]/70">{stat.hint}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-6 py-12 md:px-10 print:space-y-10 print:py-8">
        {/* Highlights Showcase */}
        {showHighlights ? (
          <section id="highlights" className="scroll-mt-20">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[#0B2545]/10 pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#007DC5]">
                  {highlights.curated ? "Curated selection" : "Top performing"}
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#0B2545]">
                  Highlights
                </h2>
              </div>
              <span className="text-sm text-[#1B3A5B]/70">
                {highlights.items.length}{" "}
                {highlights.items.length === 1 ? "clipping" : "clippings"}
              </span>
            </div>

            <div
              className={`grid gap-5 ${
                compact
                  ? "grid-cols-1"
                  : highlights.items.length === 1
                    ? "grid-cols-1"
                    : highlights.items.length === 2
                      ? "grid-cols-1 md:grid-cols-2"
                      : "grid-cols-1 md:grid-cols-3"
              }`}
            >
              {highlights.items.map((item) => {
                const channel = resolveCoverageChannel(item.channel, item.url);
                const pills = formatItemMetrics(item);
                const dateLabel = formatCoverageDate(item.published_at);
                return (
                  <div
                    key={`highlight-${item.coverage_id}`}
                    className="break-inside-avoid flex flex-col overflow-hidden rounded-2xl border border-[#0B2545]/10 bg-white shadow-sm transition hover:border-[#007DC5]/40 hover:shadow-md print:shadow-none"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#E3E6E9]">
                      {item.screenshot_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.screenshot_url}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#0B2545] to-[#1B3A5B] text-white">
                          <span className="font-display text-3xl font-semibold">
                            {outletInitials(item.outlet, item.title)}
                          </span>
                          <span className="mt-1 text-xs text-white/70">
                            {item.outlet || "Coverage"}
                          </span>
                        </div>
                      )}
                      <span className="absolute left-3 top-3 rounded-full bg-[#0B2545]/85 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
                        {coverageChannelLabel(channel)}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold uppercase tracking-wide text-[#007DC5]">
                          {item.outlet || "Outlet"}
                        </span>
                        {dateLabel ? (
                          <span className="text-[#1B3A5B]/70">{dateLabel}</span>
                        ) : null}
                      </div>
                      <h3 className="mt-2 font-display text-lg font-semibold leading-snug text-[#0B2545]">
                        {item.title}
                      </h3>
                      {item.notes ? (
                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#1B3A5B]">
                          {item.notes}
                        </p>
                      ) : null}

                      {pills.length > 0 ? (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {pills.map((pill) => (
                            <span
                              key={pill.label}
                              className="rounded-md bg-[#E3E6E9]/60 px-2 py-0.5 text-[11px] text-[#0B2545]"
                            >
                              <span className="text-[#1B3A5B]/70">
                                {pill.label}:
                              </span>{" "}
                              <strong className="font-semibold">
                                {pill.value}
                              </strong>
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {item.url ? (
                        <div className="mt-auto pt-4">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#007DC5] underline-offset-2 hover:underline"
                          >
                            Read coverage
                            <span aria-hidden="true">→</span>
                          </a>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Key Metrics & Visual Breakdowns */}
        {showBreakdowns ? (
          <section id="metrics" className="scroll-mt-20">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[#0B2545]/10 pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#007DC5]">
                  Performance breakdown
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#0B2545]">
                  Key metrics
                </h2>
              </div>
              {dateRange ? (
                <span className="text-sm text-[#1B3A5B]/70">{dateRange}</span>
              ) : null}
            </div>

            <div
              className={`grid gap-5 ${
                compact
                  ? "grid-cols-1"
                  : monthly.length >= 2
                    ? "grid-cols-1 lg:grid-cols-3"
                    : "grid-cols-1 md:grid-cols-2"
              }`}
            >
              {/* Coverage by Channel */}
              <div className="break-inside-avoid rounded-2xl border border-[#0B2545]/10 bg-[#E3E6E9]/20 p-5">
                <h3 className="font-display text-base font-semibold text-[#0B2545]">
                  Coverage by channel
                </h3>
                <p className="mt-0.5 text-xs text-[#1B3A5B]/70">
                  Distribution of clippings across media types
                </p>
                <ul className="mt-4 space-y-3">
                  {channelMix.map((row) => (
                    <li key={row.channel}>
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[#0B2545]">
                          {row.label}
                        </span>
                        <span className="text-[#1B3A5B]/75">
                          <strong className="font-semibold text-[#0B2545]">
                            {row.count}
                          </strong>{" "}
                          ({row.sharePct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E3E6E9]">
                        <div
                          className="h-full rounded-full bg-[#007DC5]"
                          style={{ width: `${Math.max(4, row.sharePct)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Coverage Timeline (shown when spanning >= 2 months) */}
              {monthly.length >= 2 ? (
                <div className="break-inside-avoid rounded-2xl border border-[#0B2545]/10 bg-[#E3E6E9]/20 p-5">
                  <h3 className="font-display text-base font-semibold text-[#0B2545]">
                    Coverage timeline
                  </h3>
                  <p className="mt-0.5 text-xs text-[#1B3A5B]/70">
                    Clippings published per month
                  </p>
                  <div className="mt-5 flex h-36 items-end gap-2">
                    {monthly.map((bucket) => {
                      const heightPct = Math.max(
                        12,
                        Math.round((bucket.count / maxMonthCount) * 100)
                      );
                      return (
                        <div
                          key={bucket.key}
                          className="flex flex-1 flex-col items-center gap-1.5"
                        >
                          <span className="text-[11px] font-semibold text-[#0B2545]">
                            {bucket.count}
                          </span>
                          <div className="flex h-24 w-full items-end">
                            <div
                              className="w-full rounded-t-md bg-[#0B2545] transition-all"
                              style={{ height: `${heightPct}%` }}
                              title={`${bucket.label}: ${bucket.count} ${
                                bucket.count === 1 ? "clipping" : "clippings"
                              }`}
                            />
                          </div>
                          <span className="truncate text-[10px] text-[#1B3A5B]/75">
                            {bucket.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Top Outlets */}
              <div className="break-inside-avoid rounded-2xl border border-[#0B2545]/10 bg-[#E3E6E9]/20 p-5">
                <h3 className="font-display text-base font-semibold text-[#0B2545]">
                  Top outlets
                </h3>
                <p className="mt-0.5 text-xs text-[#1B3A5B]/70">
                  Publications with the most coverage
                </p>
                <ol className="mt-4 divide-y divide-[#0B2545]/10">
                  {topOutlets.map((row, idx) => (
                    <li
                      key={row.outlet}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0B2545] text-[10px] font-semibold text-white">
                          {idx + 1}
                        </span>
                        <span className="truncate text-xs font-medium text-[#0B2545]">
                          {row.outlet}
                        </span>
                      </div>
                      <div className="shrink-0 text-right text-[11px] text-[#1B3A5B]/80">
                        <span className="font-semibold text-[#0B2545]">
                          {row.count}
                        </span>{" "}
                        {row.count === 1 ? "clip" : "clips"}
                        {row.estimatedViews > 0 ? (
                          <span className="ml-1.5 text-[#1B3A5B]/65">
                            · {formatCoverageMetric(row.estimatedViews)} views
                          </span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>
        ) : null}

        {/* Channel-Grouped Clippings */}
        {sections.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#0B2545]/15 py-12 text-center text-[#1B3A5B]/70">
            No clips in this coverage book yet.
          </p>
        ) : (
          sections.map((section) => (
            <section
              key={section.channel}
              id={`channel-${section.channel}`}
              className="scroll-mt-20"
            >
              <div className="mb-6 flex items-end justify-between gap-3 border-b border-[#0B2545]/10 pb-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#007DC5]">
                    Channel coverage
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-[#0B2545]">
                    {section.label}
                  </h2>
                </div>
                <span className="text-sm text-[#1B3A5B]/70">
                  {section.items.length}{" "}
                  {section.items.length === 1 ? "piece" : "pieces"}
                </span>
              </div>

              <ul
                className={`grid gap-5 ${
                  compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"
                }`}
              >
                {section.items.map((item) => {
                  const pills = formatItemMetrics(item);
                  const dateLabel = formatCoverageDate(item.published_at);
                  return (
                    <li
                      key={item.coverage_id}
                      className="break-inside-avoid flex flex-col overflow-hidden rounded-2xl border border-[#0B2545]/10 bg-white shadow-sm sm:flex-row print:shadow-none"
                    >
                      <div className="relative shrink-0 overflow-hidden bg-[#E3E6E9] sm:w-44">
                        {item.screenshot_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.screenshot_url}
                            alt={item.title}
                            className="h-44 w-full object-cover sm:h-full"
                          />
                        ) : (
                          <div className="flex h-36 w-full items-center justify-center bg-[#0B2545]/5 font-display text-2xl font-semibold text-[#0B2545]/40 sm:h-full">
                            {outletInitials(item.outlet, item.title)}
                          </div>
                        )}
                        {item.featured ? (
                          <span className="absolute left-2.5 top-2.5 rounded-full bg-[#007DC5] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                            Highlight
                          </span>
                        ) : null}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold uppercase tracking-wide text-[#007DC5]">
                            {item.outlet || "Outlet"}
                          </span>
                          {dateLabel ? (
                            <span className="text-[#1B3A5B]/70">
                              {dateLabel}
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-1.5 font-display text-lg font-semibold leading-snug text-[#0B2545]">
                          {item.title}
                        </h3>

                        {item.notes ? (
                          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#1B3A5B]">
                            {item.notes}
                          </p>
                        ) : null}

                        {pills.length > 0 ? (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {pills.map((pill) => (
                              <span
                                key={pill.label}
                                className="rounded-md bg-[#E3E6E9]/55 px-2 py-0.5 text-[11px] text-[#0B2545]"
                              >
                                <span className="text-[#1B3A5B]/70">
                                  {pill.label}:
                                </span>{" "}
                                <strong className="font-semibold">
                                  {pill.value}
                                </strong>
                              </span>
                            ))}
                          </div>
                        ) : null}

                        {item.url ? (
                          <div className="mt-auto pt-3">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007DC5] underline-offset-2 hover:underline"
                            >
                              Open coverage
                              <span aria-hidden="true">→</span>
                            </a>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      {/* Editorial Footer */}
      <footer className="border-t border-[#0B2545]/10 bg-[#E3E6E9]/30 px-6 py-6 md:px-10 print:bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 text-xs text-[#1B3A5B]/75">
          <p className="font-medium text-[#0B2545]">
            Peters &amp; May · Group Marketing
          </p>
          {generatedDate ? <p>Updated {generatedDate}</p> : null}
        </div>
      </footer>
    </article>
  );
}
