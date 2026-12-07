import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { isStaffSession } from "@/lib/auth/roles";
import { getSessionUser } from "@/lib/auth/session";
import { hubCookieOptions } from "@/lib/auth/cookies";
import { mcpCorsPreflight } from "@/lib/mcp/cors";
import {
  createAuthorizationCode,
  getMcpOAuthClientId,
  isAllowedRedirectUri,
  isMcpConfigured,
  randomStateToken,
  verifyMcpClientId,
} from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const CSRF_COOKIE = "mh_mcp_oauth_csrf";

function errorPage(message: string, status = 400) {
  return new NextResponse(
    `<!doctype html><html><body style="font-family:system-ui;padding:2rem"><h1>Marketing Hub</h1><p>${message}</p></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

type AuthorizeParams = {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
};

function readAuthorizeParams(source: URLSearchParams): AuthorizeParams {
  return {
    clientId: source.get("client_id")?.trim() ?? "",
    redirectUri: source.get("redirect_uri")?.trim() ?? "",
    state: source.get("state")?.trim() ?? "",
    codeChallenge: source.get("code_challenge")?.trim() ?? "",
    codeChallengeMethod: source.get("code_challenge_method")?.trim() ?? "",
  };
}

function validateAuthorizeParams(params: AuthorizeParams): string | null {
  if (!verifyMcpClientId(params.clientId)) return "Unknown OAuth client.";
  if (!params.redirectUri || !isAllowedRedirectUri(params.redirectUri)) {
    return "Invalid redirect URI.";
  }
  if (!params.codeChallenge || params.codeChallengeMethod !== "S256") {
    return "S256 PKCE is required.";
  }
  return null;
}

function sameToken(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function consentPage(
  request: NextRequest,
  params: AuthorizeParams,
  csrf: string,
  signedInAs: string
) {
  const fields = [
    ["client_id", params.clientId],
    ["redirect_uri", params.redirectUri],
    ["state", params.state],
    ["code_challenge", params.codeChallenge],
    ["code_challenge_method", params.codeChallengeMethod],
    ["csrf", csrf],
  ]
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeAttr(key)}" value="${escapeAttr(value)}" />`
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Connect ChatGPT to Marketing Hub</title>
    <style>
      body { font-family: system-ui, sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem; color: #0f172a; }
      h1 { font-size: 1.35rem; }
      p { line-height: 1.5; color: #475569; }
      button { background: #0f4c5c; color: white; border: 0; border-radius: 0.5rem; padding: 0.75rem 1rem; font-size: 1rem; cursor: pointer; }
    </style>
  </head>
  <body>
    <h1>Connect ChatGPT to Marketing Hub</h1>
    <p>Signed in as <strong>${escapeAttr(signedInAs)}</strong>.</p>
    <p>Allow this connector to use Hub tools: social drafts, themes, events, and the WhatsApp enquiry tracker.</p>
    <form method="post" action="${escapeAttr(request.nextUrl.pathname)}">
      ${fields}
      <button type="submit">Allow access</button>
    </form>
  </body>
</html>`;

  const response = new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
  response.cookies.set(CSRF_COOKIE, csrf, hubCookieOptions(10 * 60));
  return response;
}

function issueCode(params: AuthorizeParams) {
  const code = createAuthorizationCode({
    clientId: params.clientId || getMcpOAuthClientId(),
    redirectUri: params.redirectUri,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: "S256",
  });
  const target = new URL(params.redirectUri);
  target.searchParams.set("code", code);
  if (params.state) target.searchParams.set("state", params.state);
  const response = NextResponse.redirect(target, 302);
  response.cookies.set(CSRF_COOKIE, "", { ...hubCookieOptions(0), maxAge: 0 });
  return response;
}

export async function OPTIONS(request: NextRequest) {
  return mcpCorsPreflight(request);
}

export async function GET(request: NextRequest) {
  if (!isMcpConfigured()) {
    return errorPage("MCP OAuth is not configured.", 503);
  }

  const params = readAuthorizeParams(request.nextUrl.searchParams);
  if (request.nextUrl.searchParams.get("response_type")?.trim() !== "code") {
    return errorPage("Unsupported response_type.");
  }
  const invalid = validateAuthorizeParams(params);
  if (invalid) return errorPage(invalid);

  const user = await getSessionUser();
  if (!user || !isStaffSession(user.role)) {
    const login = new URL("/login", request.nextUrl.origin);
    login.searchParams.set(
      "next",
      `${request.nextUrl.pathname}${request.nextUrl.search}`
    );
    return NextResponse.redirect(login, 302);
  }

  return consentPage(
    request,
    params,
    randomStateToken(),
    user.full_name || user.email
  );
}

export async function POST(request: NextRequest) {
  if (!isMcpConfigured()) {
    return errorPage("MCP OAuth is not configured.", 503);
  }

  const user = await getSessionUser();
  if (!user || !isStaffSession(user.role)) {
    return errorPage("Sign in as staff before allowing access.", 401);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorPage("Could not read the approval form.");
  }

  const csrf = String(form.get("csrf") ?? "");
  const cookie = request.cookies.get(CSRF_COOKIE)?.value ?? "";
  if (!sameToken(csrf, cookie)) {
    return errorPage("Approval could not be confirmed. Start the connection again.");
  }

  const params = readAuthorizeParams(
    new URLSearchParams(
      ["client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method"].map(
        (key) => [key, String(form.get(key) ?? "")]
      )
    )
  );
  const invalid = validateAuthorizeParams(params);
  if (invalid) return errorPage(invalid);

  return issueCode(params);
}
