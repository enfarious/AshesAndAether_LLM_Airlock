import { createClient } from "redis";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

export const redisClient = createClient({ url: REDIS_URL });

redisClient.on("error", (err) => {
	console.error("[AIRLOCK] redis error", err);
});

export async function ensureRedisConnected() {
	if (!redisClient.isOpen) {
		await redisClient.connect();
	}
}
