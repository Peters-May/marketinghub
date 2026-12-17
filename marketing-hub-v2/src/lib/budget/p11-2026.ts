import type { BudgetLine, BudgetPayment } from "@/lib/types";
import p11Rows from "@/lib/budget/p11-marketing-2026.json";

type P11Row = {
  paid_at: string | null;
  code: string;
  job: string;
  period: string;
  amount: number;
};

/** Map a finance marketing code to the 2026 budget line draft id. */
export function draftIdForMarketingCode(
  code: string,
  job = ""
): string | null {
  const compact = code.trim().toUpperCase().replace(/\s+/g, "");
  if (!compact) return null;
  if (compact === "MP3") return null;
  if (compact === "MS1" || compact === "MSI") return "ms1";
  if (compact === "MS2") return "ms2";
  if (compact === "MP1") return "video";
  if (compact === "MP2") return "mp2";
  if (compact === "MM") return "memberships";
  if (compact === "MC") return "mc";
  if (compact === "ME") return "me";
  if (compact.startsWith("MB") || compact === "M8") return "mbx";
  if (compact.startsWith("MTG")) return "mtg";
  if (compact.startsWith("MT") || compact === "MTL") return "mtx";
  if (compact.startsWith("INDEED")) return "mtg";
  if (compact.startsWith("TRAVEL")) return "mtx";
  if (compact === "OTHER") return "mtx";
  if (compact === "FLIGHTS" || compact === "TICKET") return "mbx";
  if (compact === "TP" || compact.startsWith("TP52")) return "mtx";
  if (compact.startsWith("SGSE")) return "mtx";
  if (compact.includes("ESIM") || compact.includes("E-SIM") || compact.includes("THAILAND")) {
    return "mtx";
  }

  const blob = `${code} ${job}`.toLowerCase();
  if (compact === "PARKING") {
    if (/\barc\b/.test(blob)) return "ms1";
    if (/\b(show|breakbulk|boat)\b/.test(blob)) return "mbx";
    return "mtx";
  }
  if (compact === "DRINKS") {
    if (/\b(show|breakbulk|boat)\b/.test(blob)) return "mbx";
    return "mtx";
  }
  return null;
}

function resolveLineId(draftId: string, lines: BudgetLine[]): string {
  const id = `bln_${draftId}`;
  return lines.find((line) => line.id === id)?.id ?? id;
}

export function createP11BudgetPayments(
  lines: BudgetLine[],
  now = new Date().toISOString()
): BudgetPayment[] {
  return (p11Rows as P11Row[]).flatMap((row, index) => {
    const draftId = draftIdForMarketingCode(row.code, row.job);
    if (!draftId) return [];
    const label = [row.code, row.job].filter(Boolean).join(" · ");
    const period = row.period ? `Period ${row.period}` : "";
    return [
      {
        id: `pay_p11_${String(index + 1).padStart(3, "0")}`,
        budget_line_id: resolveLineId(draftId, lines),
        paid_at: row.paid_at,
        supplier: row.job || row.code,
        description: [label, period].filter(Boolean).join(" · "),
        amount: row.amount,
        status: "paid",
        invoice_url: "",
        created_by: "P11 marketing breakdown",
        created_by_user_id: null,
        created_at: now,
        updated_at: now,
      },
    ];
  });
}

/** True when store still has superseded P6 or P10 finance breakdown payments. */
export function hasLegacyFinanceBudgetPayments(
  payments: BudgetPayment[]
): boolean {
  return payments.some(
    (payment) =>
      payment.id.startsWith("pay_p6_") || payment.id.startsWith("pay_p10_")
  );
}

export function stripLegacyFinanceBudgetPayments(
  payments: BudgetPayment[]
): BudgetPayment[] {
  return payments.filter(
    (payment) =>
      !payment.id.startsWith("pay_p6_") && !payment.id.startsWith("pay_p10_")
  );
}
