import { z } from "zod";
import { env } from "./env.js";

/**
 * Shape returned by the API's Discord license lookup.
 *
 * `expiresAt` is optional/nullable on purpose: lifetime licenses have no
 * expiry in the database (`license.expires_at IS NULL`), so depending on how
 * the endpoint serialises them we may get `null`, an absent field, or a
 * sentinel far-future date. `plan === "lifetime"` is the authoritative signal.
 */
const licenseResponseSchema = z.object({
  valid: z.boolean(),
  plan: z.string().nullish(),
  expiresAt: z.string().nullish(),
});

export type LicenseCheck =
  | { valid: false }
  | { valid: true; plan: string; lifetime: boolean; expiresAt: Date | null };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Ask the API whether this Discord ID owns a valid license.
 *
 * The Discord ID is matched against `account.account_id` where
 * `provider_id = 'discord'`, which is how the web app links Discord logins to
 * users, and from there to redeemed licenses.
 *
 * Throws ApiError on transport/HTTP failures so callers can distinguish
 * "the API says no" from "we could not reach the API" — the difference
 * matters a lot in the expiry job, where the wrong read revokes a role.
 */
export async function checkLicenseByDiscordId(discordId: string): Promise<LicenseCheck> {
  const url = `${env.API_BASE_URL.replace(/\/+$/, "")}/discord/license/${encodeURIComponent(discordId)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${env.API_TOKEN}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    throw new ApiError(`License lookup failed: ${(cause as Error).message}`);
  }

  // A 404 is a definitive "no license for this Discord ID", not an outage.
  if (response.status === 404) return { valid: false };

  if (!response.ok) {
    throw new ApiError(`License lookup returned HTTP ${response.status}`, response.status);
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ApiError("License lookup returned a non-JSON body");
  }

  const parsed = licenseResponseSchema.safeParse(json);
  if (!parsed.success) throw new ApiError("License lookup returned an unexpected body");

  const data = parsed.data;
  if (!data.valid) return { valid: false };

  const plan = (data.plan ?? "unknown").trim();
  const lifetime = plan.toLowerCase() === "lifetime";

  let expiresAt: Date | null = null;
  if (!lifetime && data.expiresAt) {
    const parsedDate = new Date(data.expiresAt);
    if (!Number.isNaN(parsedDate.getTime())) expiresAt = parsedDate;
  }

  return { valid: true, plan, lifetime, expiresAt };
}
