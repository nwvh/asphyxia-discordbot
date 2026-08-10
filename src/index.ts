import { ActivityType, Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { commands } from "./commands/index.js";
import { closeMongo, connectMongo } from "./db/mongo.js";
import { env } from "./env.js";
import { startExpiryJob } from "./jobs/expiry.js";
import { logger } from "./logger.js";

const client = new Client({
  // Guilds is all that's needed: slash commands arrive over the interaction
  // gateway, and members are fetched on demand via REST.
  intents: [GatewayIntentBits.Guilds],
  // Renders as "Playing asphyxia.dev". Set here rather than after ready so it
  // is part of the initial IDENTIFY and there is no window without it.
  presence: {
    status: "online",
    activities: [{ name: "asphyxia.dev", type: ActivityType.Playing }],
  },
});

client.once(Events.ClientReady, (ready) => {
  logger.info("bot", `Logged in as ${ready.user.tag}`);
  startExpiryJob(ready);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const command = commands.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (error) {
    logger.error("bot", `Command /${interaction.commandName} threw`, error);

    const payload = { content: "Something went wrong. Please try again later.", flags: MessageFlags.Ephemeral } as const;
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content: payload.content, embeds: [] }).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }
  }
});

async function main() {
  await connectMongo();
  await client.login(env.DISCORD_TOKEN);
}

async function shutdown(signal: string) {
  logger.info("bot", `Received ${signal}, shutting down`);
  await client.destroy();
  await closeMongo();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

main().catch((error) => {
  logger.error("bot", "Startup failed", error);
  process.exit(1);
});
