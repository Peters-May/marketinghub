import { afterEach, describe, expect, it } from "vitest";
import {
  allowDemoAuth,
  missingDedicatedSecrets,
  productionAuthMisconfigured,
} from "@/lib/auth/config";
import { visitorSecretRequired } from "@/lib/chat/auth";
import { requireWebhookSecret } from "@/lib/data/web-enquiries";
import { isAllowedRedirectUri, verifyMcpClient, verifyMcpClientId } from "@/lib/mcp/oauth";
import { bearerMatches } from "@/lib/security/bearer";
import { isPublicWebUrl } from "@/lib/security/safe-remote-url";

const ORIGINAL = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(ORIGINAL)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("demo auth", () => {
  it("does not open a demo admin on preview", () => {
    process.env.VERCEL_ENV = "preview";
    process.env.AUTH_BYPASS = "true";
    expect(allowDemoAuth()).toBe(false);
  });

  it("treats missing production secrets as misconfigured", () => {
    process.env.VERCEL_ENV = "production";
    delete process.env.AUTH_BYPASS;
    delete process.env.AUTH_GATE_SECRET;
    delete process.env.MEDIA_ACCESS_SECRET;
    delete process.env.CREDENTIALS_ENCRYPTION_KEY;
    expect(missingDedicatedSecrets()).toBe(true);
    expect(productionAuthMisconfigured()).toBe(true);
  });
});

describe("MCP client secret", () => {
  it("rejects a token request that omits the secret", () => {
    process.env.HUB_MCP_API_KEY = "test-mcp-secret";
    expect(verifyMcpClientId("marketing-hub-chatgpt")).toBe(true);
    expect(verifyMcpClient("marketing-hub-chatgpt", "")).toBe(false);
    expect(verifyMcpClient("marketing-hub-chatgpt", null)).toBe(false);
    expect(verifyMcpClient("marketing-hub-chatgpt", "test-mcp-secret")).toBe(true);
  });

  it("allows only exact connector callbacks on production", () => {
    process.env.VERCEL_ENV = "production";
    expect(
      isAllowedRedirectUri("https://chatgpt.com/connector_platform_oauth_redirect")
    ).toBe(true);
    expect(isAllowedRedirectUri("https://evil.chatgpt.com/callback")).toBe(false);
    expect(isAllowedRedirectUri("http://localhost:3001/callback")).toBe(false);
  });
});

describe("public endpoints", () => {
  it("requires the chat visitor secret on production when the flag is unset", () => {
    process.env.VERCEL_ENV = "production";
    delete process.env.CHAT_REQUIRE_VISITOR_SECRET;
    expect(visitorSecretRequired()).toBe(true);
    process.env.CHAT_REQUIRE_VISITOR_SECRET = "false";
    expect(visitorSecretRequired()).toBe(false);
  });

  it("does not accept the enquiry secret in the query string", () => {
    process.env.WEB_ENQUIRY_WEBHOOK_SECRET = "enquiry-secret";
    const query = new Request("https://hub.example/api/enquiries?key=enquiry-secret", {
      method: "POST",
    });
    const header = new Request("https://hub.example/api/enquiries", {
      method: "POST",
      headers: { "x-webhook-secret": "enquiry-secret" },
    });
    expect(requireWebhookSecret(query)).toBe(false);
    expect(requireWebhookSecret(header)).toBe(true);
  });

  it("compares cron bearer tokens in constant time", () => {
    expect(bearerMatches("Bearer cron-secret", "cron-secret")).toBe(true);
    expect(bearerMatches("Bearer wrong", "cron-secret")).toBe(false);
    expect(bearerMatches(null, "cron-secret")).toBe(false);
  });

  it("rejects private and local Open Graph targets", () => {
    expect(isPublicWebUrl("https://www.example.com/story")).toBe(true);
    expect(isPublicWebUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isPublicWebUrl("http://localhost/admin")).toBe(false);
    expect(isPublicWebUrl("http://10.0.0.5/")).toBe(false);
  });
});
