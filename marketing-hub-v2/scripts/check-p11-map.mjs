import rows from "../src/lib/budget/p11-marketing-2026.json" with { type: "json" };

function draftIdForMarketingCode(code, job = "") {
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
  if (
    compact.includes("ESIM") ||
    compact.includes("E-SIM") ||
    compact.includes("THAILAND")
  ) {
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

const unmapped = new Map();
let mapped = 0;
let sum = 0;
const byLine = {};
const byPeriod = {};
for (const row of rows) {
  const id = draftIdForMarketingCode(row.code, row.job);
  if (!id) {
    unmapped.set(row.code, (unmapped.get(row.code) || 0) + row.amount);
    continue;
  }
  mapped++;
  sum += row.amount;
  byLine[id] = (byLine[id] || 0) + row.amount;
  byPeriod[row.period] = (byPeriod[row.period] || 0) + row.amount;
}

console.log("json rows", rows.length, "mapped", mapped);
console.log("mapped sum", Math.round(sum * 100) / 100);
console.log(
  Object.fromEntries(
    Object.entries(byLine).map(([k, v]) => [k, Math.round(v * 100) / 100])
  )
);
console.log(
  "periods",
  Object.fromEntries(
    Object.entries(byPeriod).map(([k, v]) => [k, Math.round(v * 100) / 100])
  )
);
console.log(
  "unmapped",
  Object.fromEntries(
    [...unmapped.entries()].map(([k, v]) => [k, Math.round(v * 100) / 100])
  )
);
