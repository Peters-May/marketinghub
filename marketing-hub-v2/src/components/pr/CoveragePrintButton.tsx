"use client";

export function CoveragePrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#0B2545]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#0B2545] transition hover:border-[#007DC5] hover:text-[#007DC5] print:hidden"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className="h-3.5 w-3.5"
      >
        <path
          d="M6 7V3.75C6 3.336 6.336 3 6.75 3h6.5c.414 0 .75.336.75.75V7M5 14H4a1.5 1.5 0 0 1-1.5-1.5v-3A1.5 1.5 0 0 1 4 8h12a1.5 1.5 0 0 1 1.5 1.5v3A1.5 1.5 0 0 1 16 14h-1M6.75 11.5h6.5c.414 0 .75.336.75.75v4c0 .414-.336.75-.75.75h-6.5a.75.75 0 0 1-.75-.75v-4c0-.414.336-.75.75-.75Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      Print / Save PDF
    </button>
  );
}
