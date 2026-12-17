/** Prefer linked event year, then finance accounting period, then payment date. */
export function budgetPaymentYear(
  payment: {
    event_id?: string | null;
    paid_at?: string | null;
    description?: string | null;
  },
  eventYearById: Map<string, string>
): string | null {
  if (payment.event_id) {
    const linked = eventYearById.get(payment.event_id);
    if (linked) return linked;
  }
  const period = /Period\s+[A-Za-z]{3,9}\s+(20\d{2})/i.exec(
    payment.description ?? ""
  );
  if (period) return period[1];
  const match = /^(\d{4})/.exec(payment.paid_at ?? "");
  return match?.[1] ?? null;
}
