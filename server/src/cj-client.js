import { HttpError } from "./validation.js";

const CJ_BASE = "https://developers.cjdropshipping.com/api2.0/v1";
let credentials;
let tokenRequest;

async function cjRequest(path, { token, body } = {}) {
  let response;
  try {
    response = await fetch(`${CJ_BASE}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        ...(token ? { "CJ-Access-Token": token } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new HttpError(502, "CJ is unavailable. Try again later.");
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new HttpError(502, "CJ returned an invalid response.");
  }
  // Do not forward upstream errors verbatim: they may contain account details.
  if (!response.ok || payload.result !== true || payload.code !== 200) {
    throw new HttpError(response.status === 429 ? 503 : 502, "CJ rejected the request. Check the API key or try again later.");
  }
  return payload.data;
}

function expiresAt(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now() + 60 * 60 * 1000;
}

async function accessToken() {
  const apiKey = process.env.CJ_API_KEY?.trim();
  if (!apiKey) throw new HttpError(503, "Configure CJ_API_KEY on the server first.");
  if (credentials?.key !== apiKey) credentials = undefined;
  if (credentials?.accessExpiry > Date.now() + 60_000) return credentials.accessToken;
  if (!tokenRequest) {
    tokenRequest = (async () => {
      const canRefresh = credentials?.refreshToken && credentials.refreshExpiry > Date.now() + 60_000;
      const data = canRefresh
        ? await cjRequest("/authentication/refreshAccessToken", { body: { refreshToken: credentials.refreshToken } })
        : await cjRequest("/authentication/getAccessToken", { body: { apiKey } });
      if (typeof data?.accessToken !== "string" || !data.accessToken) {
        throw new HttpError(502, "CJ did not return an access token.");
      }
      credentials = {
        key: apiKey,
        accessToken: data.accessToken,
        accessExpiry: expiresAt(data.accessTokenExpiryDate),
        refreshToken: data.refreshToken,
        refreshExpiry: expiresAt(data.refreshTokenExpiryDate),
      };
      return credentials.accessToken;
    })().finally(() => { tokenRequest = undefined; });
  }
  return tokenRequest;
}

export async function cjProductList(keyword, page) {
  const params = new URLSearchParams({ keyWord: keyword, page: String(page), size: "20" });
  return cjRequest(`/product/listV2?${params}`, { token: await accessToken() });
}

export async function cjProductDetail(pid) {
  const params = new URLSearchParams({ pid });
  return cjRequest(`/product/query?${params}`, { token: await accessToken() });
}
