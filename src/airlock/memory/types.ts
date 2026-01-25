export type InteractionRecord = {
	timestamp: number;
	sourceId: string;
	sourceName: string;
	action: string;
	content?: string;
};

export type DispositionEntry = {
	feeling: "friendly" | "hostile" | "neutral";
	strength: number;
	lastInteractionAt: number;
	reason?: string;
};

export type DispositionSummary = Record<string, DispositionEntry>;

export type EmotionalState = {
	mood: string;
	intensity: number;
	reason: string;
	expiresAt: number;
};

export type NPCHotMemory = {
	npcId: string;
	emotional: EmotionalState;
	dispositions: DispositionSummary;
	recentInteractions: InteractionRecord[];
	nearbyNpcs: string[];
	loadedAt: number;
	ttl: number;
	sync?: {
		lastSyncedAt: number;
		interactionsSinceSync: number;
	};
	knownFacts?: string[];
};

export type CompanionMemoryRecord = {
	companionId: string;
	interactions: InteractionRecord[];
	dispositionSummary: DispositionSummary;
	knownFacts: string[];
};

export type MemoryStoreOptions = {
	ttlSeconds: number;
	maxRecent: number;
	syncEveryInteractions: number;
	syncEveryMs: number;
};

export type MemoryStoreDeps = {
	cache: {
		get(key: string): Promise<string | null>;
		setex(key: string, ttlSeconds: number, value: string): Promise<void>;
	};
	repo: {
		findByCompanionId(companionId: string): Promise<CompanionMemoryRecord | null>;
		upsert(record: CompanionMemoryRecord): Promise<void>;
	};
	now?: () => number;
	options?: Partial<MemoryStoreOptions>;
};
