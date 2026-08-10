import { REST, Routes } from "discord.js";
import { commands } from "./commands/index.js";
import { env } from "./env.js";
import { logger } from "./logger.js";

/**
 * Registers the slash commands with Discord. Run once after changing a
 * command's name, description, or options — not needed on every boot.
 */
async function main() {
  const body = [...commands.values()].map((command) => command.data.toJSON());
  const rest = new REST().setToken(env.DISCORD_TOKEN);

  await rest.put(Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DISCORD_GUILD_ID), { body });

  logger.info("deploy", `Registered ${body.length} command(s) in guild ${env.DISCORD_GUILD_ID}`);
}

main().catch((error) => {
  logger.error("deploy", "Command registration failed", error);
  process.exit(1);
});
