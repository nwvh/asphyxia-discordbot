import type { Client } from "discord.js";
import cron from "node-cron";
import { ApiError, checkLicenseByDiscordId } from "../api.js";
import { findDueForRecheck, markChecked, markRevoked, removeLinkedUser } from "../db/linked-users.js";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { revokeCustomerRole } from "../roles.js";

/** Spacing between per-user API calls, to stay clear of any rate limiting. */
const THROTTLE_MS = 250;

export function startExpiryJob(client: Client<true>): cron.ScheduledTask {
  const task = cron.schedule(
    env.EXPIRY_CRON,
    () => {
      void runExpiryCheck(client).catch((error) => logger.error("expiry", "Run failed", error));
    },
    { timezone: env.CRON_TIMEZONE },
  );

  logger.info("expiry", `Scheduled "${env.EXPIRY_CRON}" (${env.CRON_TIMEZONE})`);
  return task;
}

/**
 * Re-verifies every tracked non-lifetime customer whose license expires today
 * (or already lapsed) and strips the Customer role from those who didn't renew.
 */
export async function runExpiryCheck(client: Client<true>): Promise<void> {
  const due = await findDueForRecheck(new Date());
  logger.info("expiry", `${due.length} license(s) due for re-check`);

  let renewed = 0;
  let revoked = 0;
  let skipped = 0;

  for (const record of due) {
    try {
      const result = await checkLicenseByDiscordId(record.discordId);

      if (result.valid) {
        if (result.lifetime) {
          // Upgraded to lifetime: stop tracking them entirely.
          await removeLinkedUser(record.discordId);
        } else if (result.expiresAt && result.expiresAt.getTime() > record.expiresAt.getTime()) {
          await markChecked(record.discordId, result.expiresAt, result.plan);
        } else {
          // Still valid but the stored expiry hasn't moved — e.g. the license
          // expires later today. Re-checked on the next run.
          await markChecked(record.discordId, result.expiresAt ?? record.expiresAt, result.plan);
        }
        renewed++;
        continue;
      }

      const removedFrom = await revokeCustomerRole(record.guildId, record.discordId, client);
      await markRevoked(record.discordId);
      revoked++;
      logger.info(
        "expiry",
        removedFrom
          ? `Revoked Customer role from ${record.discordId} (${record.plan} expired)`
          : `${record.discordId} is no longer in the guild; marked revoked`,
      );
    } catch (error) {
      // An API outage must never cost a paying customer their role, so a
      // failed lookup leaves the record untouched for the next run.
      skipped++;
      const reason = error instanceof ApiError ? error.message : String(error);
      logger.error("expiry", `Skipped ${record.discordId}: ${reason}`);
    }

    await sleep(THROTTLE_MS);
  }

  logger.info("expiry", `Done — ${renewed} still valid, ${revoked} revoked, ${skipped} skipped`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
