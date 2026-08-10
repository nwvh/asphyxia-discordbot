import { MongoClient, type Collection, type Db } from "mongodb";
import { env } from "../env.js";
import { logger } from "../logger.js";
import type { LinkedUser } from "./linked-users.js";

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectMongo(): Promise<Db> {
  if (db) return db;

  client = new MongoClient(env.MONGODB_URI);
  await client.connect();
  db = client.db(env.MONGODB_DB);

  // One document per Discord ID. Also indexed on expiresAt because the daily
  // job queries purely by that field.
  const collection = linkedUsers(db);
  await collection.createIndex({ discordId: 1 }, { unique: true });
  await collection.createIndex({ expiresAt: 1 });

  logger.info("mongo", `Connected to ${env.MONGODB_DB}`);
  return db;
}

export async function closeMongo(): Promise<void> {
  await client?.close();
  client = null;
  db = null;
}

export function getDb(): Db {
  if (!db) throw new Error("MongoDB has not been connected yet");
  return db;
}

export function linkedUsers(database: Db = getDb()): Collection<LinkedUser> {
  return database.collection<LinkedUser>("linked_users");
}
