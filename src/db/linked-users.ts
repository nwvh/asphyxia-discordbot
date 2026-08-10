import { linkedUsers } from "./mongo.js";

/**
 * A verified customer whose license expires — i.e. everything except lifetime.
 * Lifetime holders are deliberately not stored: their role never needs
 * re-checking, so a row would only be dead weight.
 */
export interface LinkedUser {
  discordId: string;
  guildId: string;
  plan: string;
  expiresAt: Date;
  linkedAt: Date;
  lastCheckedAt: Date;
  /** Set when the daily job revoked the role, kept as an audit trail. */
  revokedAt?: Date | null;
}

export async function saveLinkedUser(input: {
  discordId: string;
  guildId: string;
  plan: string;
  expiresAt: Date;
}): Promise<void> {
  const now = new Date();
  await linkedUsers().updateOne(
    { discordId: input.discordId },
    {
      $set: {
        guildId: input.guildId,
        plan: input.plan,
        expiresAt: input.expiresAt,
        lastCheckedAt: now,
        revokedAt: null,
      },
      $setOnInsert: { discordId: input.discordId, linkedAt: now },
    },
    { upsert: true },
  );
}

/** A lifetime upgrade means the record is no longer something to re-check. */
export async function removeLinkedUser(discordId: string): Promise<void> {
  await linkedUsers().deleteOne({ discordId });
}

/**
 * Everyone whose stored expiry has arrived (or already passed).
 *
 * The spec is "expiration date is today", but the query intentionally also
 * picks up anything already overdue — otherwise a single missed run (deploy,
 * outage, restart) would leave a lapsed customer with the role forever.
 */
export async function findDueForRecheck(now: Date): Promise<LinkedUser[]> {
  const endOfToday = new Date(now);
  endOfToday.setUTCHours(23, 59, 59, 999);

  return linkedUsers()
    .find({ expiresAt: { $lte: endOfToday }, revokedAt: null })
    .toArray();
}

export async function markChecked(discordId: string, expiresAt: Date, plan: string): Promise<void> {
  await linkedUsers().updateOne(
    { discordId },
    { $set: { lastCheckedAt: new Date(), expiresAt, plan } },
  );
}

export async function markRevoked(discordId: string): Promise<void> {
  await linkedUsers().updateOne(
    { discordId },
    { $set: { lastCheckedAt: new Date(), revokedAt: new Date() } },
  );
}
