import { DiscordAPIError, RESTJSONErrorCodes, type Client, type GuildMember } from "discord.js";
import { env } from "./env.js";

export function hasCustomerRole(member: GuildMember): boolean {
  return member.roles.cache.has(env.CUSTOMER_ROLE_ID);
}

export async function grantCustomerRole(member: GuildMember): Promise<void> {
  if (hasCustomerRole(member)) return;
  await member.roles.add(env.CUSTOMER_ROLE_ID, "Asphyxia license verified via /link");
}

/**
 * Returns true if the role was removed, false if the member is no longer in
 * the guild (left or was banned) — that is an expected outcome for the daily
 * job, not a failure worth retrying.
 */
export async function revokeCustomerRole(
  guildId: string,
  discordId: string,
  client: Client<true>,
): Promise<boolean> {
  let member: GuildMember;
  try {
    const guild = await client.guilds.fetch(guildId);
    member = await guild.members.fetch(discordId);
  } catch (error) {
    if (isUnknownMember(error)) return false;
    throw error;
  }

  if (!member.roles.cache.has(env.CUSTOMER_ROLE_ID)) return true;
  await member.roles.remove(env.CUSTOMER_ROLE_ID, "Asphyxia license expired and was not renewed");
  return true;
}

function isUnknownMember(error: unknown): boolean {
  return (
    error instanceof DiscordAPIError &&
    (error.code === RESTJSONErrorCodes.UnknownMember || error.code === RESTJSONErrorCodes.UnknownUser)
  );
}
