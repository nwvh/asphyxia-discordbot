import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  DISCORD_TOKEN: z.string().min(1, "DISCORD_TOKEN is required"),
  DISCORD_CLIENT_ID: z.string().min(1, "DISCORD_CLIENT_ID is required"),
  // Guild the Customer role lives in. Commands are registered here too, which
  // makes deploys instant instead of waiting on the global command cache.
  DISCORD_GUILD_ID: z.string().min(1, "DISCORD_GUILD_ID is required"),
  CUSTOMER_ROLE_ID: z.string().min(1).default("1521914283829624932"),

  API_BASE_URL: z.string().url("API_BASE_URL must be a URL"),
  API_TOKEN: z.string().min(1, "API_TOKEN is required"),

  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  MONGODB_DB: z.string().min(1).default("asphyxia_discordbot"),

  // Standard cron expression, evaluated in CRON_TIMEZONE. Default: 03:00 daily.
  EXPIRY_CRON: z.string().min(1).default("0 3 * * *"),
  CRON_TIMEZONE: z.string().min(1).default("UTC"),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env = parsed.data;
