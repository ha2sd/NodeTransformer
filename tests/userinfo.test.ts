import { describe, expect, it } from "vitest";
import {
  parseUserinfoHeader,
  resolveSubscriptionHeaders,
} from "../src/worker/engine/userinfo";

describe("Subscription-Userinfo", () => {
  it("parses and aggregates multiple airports", () => {
    const parsed = parseUserinfoHeader("upload=100; download=200; total=1000; expire=1799999999");
    expect(parsed).toEqual({
      upload: 100,
      download: 200,
      total: 1000,
      expire: 1799999999,
    });

    const airports = [
      {
        is_primary: 1,
        enabled: 1,
        userinfo_header: "upload=100; download=200; total=1000; expire=1800000000",
        update_interval: 24,
      },
      {
        is_primary: 0,
        enabled: 1,
        userinfo_header: "upload=50; download=150; total=2000; expire=1750000000",
        update_interval: 12,
      },
    ];

    const primaryRes = resolveSubscriptionHeaders(airports, "primary");
    expect(primaryRes.userinfo).toBe("upload=100; download=200; total=1000; expire=1800000000");
    expect(primaryRes.updateInterval).toBe("24");

    const aggRes = resolveSubscriptionHeaders(airports, "aggregate");
    expect(aggRes.userinfo).toBe("upload=150; download=350; total=3000; expire=1750000000");
  });
});
