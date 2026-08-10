import {
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import { ApiError, checkLicenseByDiscordId } from "../api.js";
import { removeLinkedUser, saveLinkedUser } from "../db/linked-users.js";
import { logger } from "../logger.js";
import { grantCustomerRole, hasCustomerRole } from "../roles.js";

const GREEN = 0x2ecc71;
const RED = 0xed4245;

export const data = new SlashCommandBuilder()
  .setName("link")
  .setDescription("Verify your Asphyxia license and get the Customer role.")
  .setDMPermission(false);

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) {
    await interaction.reply({
      content: "Run this command in the Asphyxia server.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Checked before anything else: an already-linked member needs no API call,
  // and the daily job is what keeps their role honest from here on.
  if (hasCustomerRole(interaction.member)) {
    await interaction.reply({
      embeds: [
        failure(
          "Already linked",
          "You already have the Customer role. If your license has changed, it will be picked up automatically when the current one expires.",
        ),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // The API round-trip plus a role write comfortably exceeds Discord's 3s
  // window, so acknowledge first. Ephemeral: a license check is the user's
  // business, not the channel's.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const discordId = interaction.user.id;

  let result: Awaited<ReturnType<typeof checkLicenseByDiscordId>>;
  try {
    result = await checkLicenseByDiscordId(discordId);
  } catch (error) {
    logger.error("link", `License lookup failed for ${discordId}`, error);
    await interaction.editReply({
      embeds: [
        failure(
          "Verification unavailable",
          "We couldn't reach the license service. Please try again in a few minutes.",
        ),
      ],
    });
    return;
  }

  if (!result.valid) {
    await interaction.editReply({
      embeds: [
        failure(
          "No valid license found",
          "We couldn't find an active Asphyxia license linked to this Discord account. Make sure you signed in to the dashboard with this same Discord account and that your license is redeemed.",
        ),
      ],
    });
    return;
  }

  try {
    await grantCustomerRole(interaction.member);
  } catch (error) {
    logger.error("link", `Failed to assign the Customer role to ${discordId}`, error);
    await interaction.editReply({
      embeds: [
        failure(
          "Couldn't assign your role",
          "Your license is valid, but we couldn't give you the Customer role. Please contact staff.",
        ),
      ],
    });
    return;
  }

  // Only expiring plans are tracked — lifetime holders never need re-checking.
  // Deleting on lifetime matters for upgrades: someone who was monthly and
  // bought lifetime should stop being re-checked.
  if (result.lifetime) {
    await removeLinkedUser(discordId).catch((error) =>
      logger.error("link", `Failed to clear tracking row for ${discordId}`, error),
    );
  } else if (result.expiresAt) {
    await saveLinkedUser({
      discordId,
      guildId: interaction.guildId,
      plan: result.plan,
      expiresAt: result.expiresAt,
    }).catch((error) => logger.error("link", `Failed to persist ${discordId}`, error));
  } else {
    // Valid, not lifetime, but no usable expiry: the role is granted, but the
    // daily job has nothing to key off. Surfaced loudly rather than silently
    // creating an unexpirable Customer.
    logger.warn("link", `${discordId} has plan "${result.plan}" with no expiry date; not tracked`);
  }

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setColor(GREEN)
        .setTitle("Successfully linked")
        .setDescription(
          `Your ${result.plan} license has been successfully verified. You have been granted the Customer role.`,
        ),
    ],
  });

  logger.info("link", `Linked ${discordId} (${result.plan})`);
}

function failure(title: string, description: string): EmbedBuilder {
  return new EmbedBuilder().setColor(RED).setTitle(title).setDescription(description);
}
