import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryStore, bumpInteraction } from "../src/airlock/memory/MemoryStore.js";
import { CompanionMemoryRecord, NPCHotMemory } from "../src/airlock/memory/types.js";

class FakeCache {
	private data = new Map<string, string>();
	async get(key: string) {
		return this.data.get(key) ?? null;
	}
	async setex(key: string, _ttlSeconds: number, value: string) {
		this.data.set(key, value);
	}
}

class FakeRepo {
	public records = new Map<string, CompanionMemoryRecord>();
	public upserted: CompanionMemoryRecord[] = [];

	async findByCompanionId(companionId: string) {
		return this.records.get(companionId) ?? null;
	}

	async upsert(record: CompanionMemoryRecord) {
		this.records.set(record.companionId, record);
		this.upserted.push(record);
	}
}

test("MemoryStore.get returns cached memory when present", async () => {
	const cache = new FakeCache();
	const repo = new FakeRepo();
	const now = 1_000_000;
	const memory: NPCHotMemory = {
		npcId: "npc-1",
		emotional: { mood: "neutral", intensity: 50, reason: "ok", expiresAt: now + 1000 },
		dispositions: {},
		recentInteractions: [],
		nearbyNpcs: [],
		loadedAt: now,
		ttl: 3600,
	};
	await cache.setex("npc:npc-1:memory", 3600, JSON.stringify(memory));

	const store = new MemoryStore({ cache, repo, now: () => now });
	const loaded = await store.get("npc-1");

	assert.equal(loaded.npcId, "npc-1");
	assert.equal(repo.upserted.length, 0);
});

test("MemoryStore.get hydrates from repo and caches on miss", async () => {
	const cache = new FakeCache();
	const repo = new FakeRepo();
	repo.records.set("npc-2", {
		companionId: "npc-2",
		interactions: [{ timestamp: 1, sourceId: "c1", sourceName: "Kael", action: "spoke" }],
		dispositionSummary: { c1: { feeling: "friendly", strength: 80, lastInteractionAt: 1 } },
		knownFacts: ["Kael is strong"],
	});

	const store = new MemoryStore({ cache, repo, now: () => 2_000_000 });
	const loaded = await store.get("npc-2");

	assert.equal(loaded.recentInteractions.length, 1);
	const cached = await cache.get("npc:npc-2:memory");
	assert.ok(cached);
});

test("MemoryStore.save syncs to repo based on interaction thresholds", async () => {
	const cache = new FakeCache();
	const repo = new FakeRepo();
	const store = new MemoryStore({
		cache,
		repo,
		now: () => 3_000_000,
		options: { syncEveryInteractions: 2, syncEveryMs: 10_000 },
	});

	const memory = await store.get("npc-3");
	bumpInteraction(
		memory,
		{ timestamp: 1, sourceId: "c1", sourceName: "Kael", action: "spoke" },
		30
	);
	await store.save("npc-3", memory);
	assert.equal(repo.upserted.length, 0);

	bumpInteraction(
		memory,
		{ timestamp: 2, sourceId: "c2", sourceName: "Aria", action: "spoke" },
		30
	);
	await store.save("npc-3", memory);
	assert.equal(repo.upserted.length, 1);
});
