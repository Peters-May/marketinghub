import { afterEach, describe, expect, it, vi } from "vitest";
import { noStoreFetch } from "@/lib/supabase/no-store-fetch";

describe("noStoreFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forces cache no-store so share lookups stay live after a post edit", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);

    await noStoreFetch("https://example.supabase.co/rest/v1/rpc/hub_content_by_share_token", {
      method: "POST",
      cache: "force-cache",
      body: JSON.stringify({ p_token: "abcdefghij1234567890ab" }),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      cache: "no-store",
    });
  });
});
