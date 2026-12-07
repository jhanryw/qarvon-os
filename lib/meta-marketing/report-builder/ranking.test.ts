import { describe, expect, it } from "vitest";
import { rankAds, type RankableAd } from "@/lib/meta-marketing/report-builder/ranking";
import { defaultReportBuilderConfig } from "@/lib/meta-marketing/report-builder/templates";
import type { AggregatedMetrics } from "@/lib/meta-marketing/types";

function metrics(partial: Partial<AggregatedMetrics>): AggregatedMetrics {
  return {
    spend: 0,
    impressions: null,
    clicks: null,
    leads: null,
    conversationsStarted: null,
    purchases: null,
    conversionValue: null,
    addToCart: null,
    ...partial,
  };
}

function ad(id: string, name: string, status: string, m: Partial<AggregatedMetrics>): RankableAd {
  return { id, name, status, metrics: metrics(m) };
}

describe("rankAds", () => {
  it("orders by highest investment (SPEND_DESC) by default", () => {
    const ads = [ad("1", "A", "ACTIVE", { spend: 10 }), ad("2", "B", "ACTIVE", { spend: 50 }), ad("3", "C", "ACTIVE", { spend: 30 })];
    const config = defaultReportBuilderConfig("BEST_ADS").ranking;
    const ranked = rankAds(ads, { ...config, countMode: "ALL" }, () => true);
    expect(ranked.map((a) => a.id)).toEqual(["2", "3", "1"]);
  });

  it("orders ascending for lowest-cost criteria (CPA_ASC) and pushes non-calculable to the end", () => {
    const ads = [
      ad("1", "A", "ACTIVE", { spend: 100, purchases: 10 }), // cpa = 10
      ad("2", "B", "ACTIVE", { spend: 100, purchases: 50 }), // cpa = 2
      ad("3", "C", "ACTIVE", { spend: 100, purchases: null }), // cpa indisponível (null)
    ];
    const config = defaultReportBuilderConfig("BEST_ADS").ranking;
    const ranked = rankAds(ads, { ...config, countMode: "ALL", criterion: "CPA_ASC" }, () => true);
    expect(ranked.map((a) => a.id)).toEqual(["2", "1", "3"]);
  });

  it("respects TOP count", () => {
    const ads = [ad("1", "A", "ACTIVE", { spend: 10 }), ad("2", "B", "ACTIVE", { spend: 50 }), ad("3", "C", "ACTIVE", { spend: 30 })];
    const config = defaultReportBuilderConfig("BEST_ADS").ranking;
    const ranked = rankAds(ads, { ...config, countMode: "TOP", topCount: 2 }, () => true);
    expect(ranked.map((a) => a.id)).toEqual(["2", "3"]);
  });

  it("filters to active-only when countMode is ALL_ACTIVE", () => {
    const ads = [ad("1", "A", "ACTIVE", { spend: 50 }), ad("2", "B", "PAUSED", { spend: 100 })];
    const config = defaultReportBuilderConfig("BEST_ADS").ranking;
    const ranked = rankAds(ads, { ...config, countMode: "ALL_ACTIVE" }, () => true);
    expect(ranked.map((a) => a.id)).toEqual(["1"]);
  });

  it("filters by minInvestment and minResults", () => {
    const ads = [
      ad("1", "A", "ACTIVE", { spend: 5, conversationsStarted: 20 }),
      ad("2", "B", "ACTIVE", { spend: 50, conversationsStarted: 1 }),
      ad("3", "C", "ACTIVE", { spend: 50, conversationsStarted: 20 }),
    ];
    const config = defaultReportBuilderConfig("BEST_ADS").ranking;
    const ranked = rankAds(ads, { ...config, countMode: "ALL", minInvestment: 10, minResults: 5 }, () => true);
    expect(ranked.map((a) => a.id)).toEqual(["3"]);
  });

  it("matches manual ad names case-insensitively, ignoring entities not listed", () => {
    const ads = [ad("1", "Anúncio Verão", "ACTIVE", { spend: 10 }), ad("2", "Anúncio Inverno", "ACTIVE", { spend: 20 })];
    const config = defaultReportBuilderConfig("BEST_ADS").ranking;
    const ranked = rankAds(ads, { ...config, countMode: "MANUAL", manualAdNames: ["anúncio verão"] }, () => true);
    expect(ranked.map((a) => a.id)).toEqual(["1"]);
  });

  it("never considers only the first page — ranks correctly across a very large set", () => {
    const ads = Array.from({ length: 5000 }, (_, i) => ad(String(i), `Ad ${i}`, "ACTIVE", { spend: i }));
    const config = defaultReportBuilderConfig("BEST_ADS").ranking;
    const ranked = rankAds(ads, { ...config, countMode: "TOP", topCount: 3 }, () => true);
    expect(ranked.map((a) => a.id)).toEqual(["4999", "4998", "4997"]);
  });
});
