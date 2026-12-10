import type { Metadata } from "next";
import { CoverageBookView } from "@/components/pr/CoverageBookView";
import type { PrCoverageReport } from "@/lib/types";

export const metadata: Metadata = {
  title: "Sample Coverage Report · Peters & May",
  robots: { index: false, follow: false },
};

const SAMPLE_REPORT: PrCoverageReport = {
  id: "sample_coverage_report",
  title: "Peters & May — H1 2026 Media Coverage (Sample)",
  summary:
    "Sample coverage book illustrating Peters & May's editorial layout across trade press, print features, and social channels. All figures below are placeholder values for layout review.",
  status: "published",
  share_token: "example",
  share_enabled: true,
  created_at: "2026-04-10T09:00:00.000Z",
  updated_at: "2026-04-10T09:00:00.000Z",
  items: [
    {
      coverage_id: "sample_1",
      title: "Complex Mediterranean to Caribbean yacht transport planning for the autumn crossing",
      url: "https://www.petersandmay.com",
      outlet: "Boat International",
      published_at: "2026-01-18T00:00:00.000Z",
      channel: "online",
      screenshot_url: "",
      audience: 420000,
      estimated_views: 18400,
      domain_authority: 74,
      notes:
        "Feature commentary on seasonal routing, port scheduling, and loadmaster preparation for superyacht transits.",
      sort_order: 0,
      featured: true,
    },
    {
      coverage_id: "sample_2",
      title: "Specialist heavy-lift and commercial marine logistics across Northern Europe",
      url: "https://www.petersandmay.com",
      outlet: "Superyacht Times",
      published_at: "2026-02-11T00:00:00.000Z",
      channel: "online",
      screenshot_url: "",
      audience: 310000,
      estimated_views: 14200,
      domain_authority: 68,
      notes:
        "Interview covering technical project cargo and bespoke cradle engineering for commercial vessels.",
      sort_order: 1,
      featured: true,
    },
    {
      coverage_id: "sample_3",
      title: "Inside the 2026 European boat show season: logistics behind the stands",
      url: "https://www.petersandmay.com",
      outlet: "IBI News",
      published_at: "2026-03-04T00:00:00.000Z",
      channel: "online",
      screenshot_url: "",
      audience: 145000,
      estimated_views: 9600,
      domain_authority: 62,
      notes:
        "Trade roundup citing Peters & May Global Yacht Transport on customs coordination and tight show-berth turnarounds.",
      sort_order: 2,
      featured: true,
    },
    {
      coverage_id: "sample_4",
      title: "Global Freight Forwarding: navigating port congestion with multimodal options",
      url: "https://www.petersandmay.com",
      outlet: "Lloyd's Loading List",
      published_at: "2026-03-22T00:00:00.000Z",
      channel: "online",
      screenshot_url: "",
      audience: 190000,
      estimated_views: 7800,
      domain_authority: 66,
      notes:
        "Industry analysis featuring commentary on air-sea contingencies for time-critical marine spares.",
      sort_order: 3,
      featured: false,
    },
    {
      coverage_id: "sample_5",
      title: "Spring Issue: Bespoke Logistics & Superyacht Support",
      url: "",
      outlet: "The Superyacht Report",
      published_at: "2026-02-25T00:00:00.000Z",
      channel: "offline",
      screenshot_url: "",
      audience: 45000,
      estimated_views: 6200,
      domain_authority: null,
      notes:
        "Two-page print editorial examining full-lifecycle logistics from shipyard launch to winter refit.",
      sort_order: 4,
      featured: false,
    },
    {
      coverage_id: "sample_6",
      title: "Loadmaster team completes multi-vessel loading in Southampton",
      url: "https://www.linkedin.com",
      outlet: "LinkedIn",
      published_at: "2026-04-02T00:00:00.000Z",
      channel: "linkedin",
      screenshot_url: "",
      audience: 28000,
      estimated_views: 4900,
      domain_authority: null,
      notes:
        "High-engagement industry post shared by partner yards and captains across the UK and Mediterranean.",
      sort_order: 5,
      featured: false,
    },
  ],
};

export default function SampleCoverageReportPage() {
  return (
    <main className="min-h-screen bg-[#E3E6E9]/40 print:bg-white">
      <CoverageBookView report={SAMPLE_REPORT} showNav />
    </main>
  );
}
