import {
	CompanionMemoryRecord,
	MemoryStoreDeps,
	MemoryStoreOptions,
	NPCHotMemory,
} from "./types.js";

const DEFAULT_OPTIONS: MemoryStoreOptions = {
	ttlSeconds: 3600,
	maxRecent: 30,
	syncEveryInteractions: 50,
	syncEveryMs: 10 * 60_000,
};

const getDefaults = (npcId: string, now: number, ttlSeconds: number): NPCHotMemory => ({
	npcId,
	emotional: {
		mood: "neutral",
		intensity: 50,
		reason: "woke up",
		expiresAt: now + 5 * 60_000,
	},
	dispositions: {},
	recentInteractions: [],
	nearbyNpcs: [],
	loadedAt: now,
	ttl: ttlSeconds,
	sync: {
		lastSyncedAt: now,
		interactionsSinceSync: 0,
	},
});

const hydrateFromPersistent = (
	npcId: string,
	persistent: CompanionMemoryRecord | null,
	now: number,
	options: MemoryStoreOptions
): NPCHotMemory => {
	const base = getDefaults(npcId, now, options.ttlSeconds);
	if (!persistent) return base;

	return {
		...base,
		dispositions: persistent.dispositionSummary ?? {},
		recentInteractions: (persistent.interactions ?? []).slice(-options.maxRecent),
		knownFacts: persistent.knownFacts ?? [],
	};
};

const shouldSync = (memory: NPCHotMemory, now: number, options: MemoryStoreOptions) => {
	const sync = memory.sync;
	if (!sync) return true;
	if (sync.interactionsSinceSync >= options.syncEveryInteractions) return true;
	if (now - sync.lastSyncedAt >= options.syncEveryMs) return true;
	return false;
};

export class MemoryStore {
	private cache: MemoryStoreDeps["cache"];
	private repo: MemoryStoreDeps["repo"];
	private now: () => number;
	private options: MemoryStoreOptions;

	constructor(deps: MemoryStoreDeps) {
		this.cache = deps.cache;
		this.repo = deps.repo;
		this.now = deps.now ?? Date.now;
		this.options = { ...DEFAULT_OPTIONS, ...(deps.options ?? {}) };
	}

	private keyFor(npcId: string) {
		return `npc:${npcId}:memory`;
	}

	async get(npcId: string): Promise<NPCHotMemory> {
		const key = this.keyFor(npcId);
		const cached = await this.cache.get(key);
		const now = this.now();
		if (cached) {
			const parsed = JSON.parse(cached) as NPCHotMemory;
			if (parsed.sync) parsed.sync.lastSyncedAt ??= now;
			return parsed;
		}

		const persistent = await this.repo.findByCompanionId(npcId);
		const memory = hydrateFromPersistent(npcId, persistent, now, this.options);
		await this.cache.setex(key, this.options.ttlSeconds, JSON.stringify(memory));
		return memory;
	}

	async save(npcId: string, memory: NPCHotMemory, forceSync = false): Promise<void> {
		const key = this.keyFor(npcId);
		const now = this.now();
		memory.ttl = this.options.ttlSeconds;
		memory.sync = memory.sync ?? { lastSyncedAt: now, interactionsSinceSync: 0 };
		await this.cache.setex(key, this.options.ttlSeconds, JSON.stringify(memory));

		if (!forceSync && !shouldSync(memory, now, this.options)) return;

		await this.repo.upsert({
			companionId: npcId,
			interactions: memory.recentInteractions ?? [],
			dispositionSummary: memory.dispositions ?? {},
			knownFacts: memory.knownFacts ?? [],
		});

		if (memory.sync) {
			memory.sync.lastSyncedAt = now;
			memory.sync.interactionsSinceSync = 0;
		}
		await this.cache.setex(key, this.options.ttlSeconds, JSON.stringify(memory));
	}
}

export const bumpInteraction = (
	memory: NPCHotMemory,
	entry: { timestamp: number; sourceId: string; sourceName: string; action: string; content?: string },
	maxRecent: number
) => {
	memory.recentInteractions.push(entry);
	if (memory.recentInteractions.length > maxRecent) {
		memory.recentInteractions.splice(0, memory.recentInteractions.length - maxRecent);
	}
	if (memory.sync) memory.sync.interactionsSinceSync += 1;
};
