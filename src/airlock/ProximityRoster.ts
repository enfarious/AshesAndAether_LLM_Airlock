export type ChannelName = "touch" | "say" | "shout" | "emote" | "see" | "hear" | "cfh";

export type ProximityEntity = {
	id: string;
	name: string;
	type: "player" | "npc" | "companion";
	bearing: number;   // 0-360 degrees
	elevation: number; // -90 to 90 degrees
	range: number;     // feet
	isMachine?: boolean;
};

export type ChannelRoster = {
	count: number;            // always present
	sample?: string[];        // only when count <= 3
	lastSpeaker?: string;     // optional, only meaningful when count <= 3
	entities: ProximityEntity[]; // always present (spatial data)
};

export type ProximityRoster = {
	channels: Record<ChannelName, ChannelRoster>;
};

export const EMPTY_ROSTER: ProximityRoster = {
	channels: {
		touch: { count: 0, entities: [] },
		say: { count: 0, entities: [] },
		shout: { count: 0, entities: [] },
		emote: { count: 0, entities: [] },
		see: { count: 0, entities: [] },
		hear: { count: 0, entities: [] },
		cfh: { count: 0, entities: [] },
	},
};

export function normalizeRoster(input: any): ProximityRoster {
	const out: ProximityRoster = JSON.parse(JSON.stringify(EMPTY_ROSTER));

	const container = input?.payload ?? input;
	if (!container?.channels) return out;

	for (const key of Object.keys(out.channels) as ChannelName[]) {
		const ch = container.channels[key];
		if (!ch) continue;

		const count = Number(ch.count ?? 0);
		out.channels[key].count = Number.isFinite(count) ? Math.max(0, count) : 0;

		const entities = Array.isArray(ch.entities) ? ch.entities : [];
		out.channels[key].entities = entities
			.filter((entity: any) => entity && typeof entity === "object")
			.map((entity: any) => ({
				id: String(entity.id ?? ""),
				name: String(entity.name ?? ""),
				type: entity.type === "player" || entity.type === "npc" || entity.type === "companion"
					? entity.type
					: "npc",
				bearing: Number.isFinite(Number(entity.bearing)) ? Number(entity.bearing) : 0,
				elevation: Number.isFinite(Number(entity.elevation)) ? Number(entity.elevation) : 0,
				range: Number.isFinite(Number(entity.range)) ? Number(entity.range) : 0,
				isMachine: typeof entity.isMachine === "boolean" ? entity.isMachine : undefined,
			}))
			.filter((entity: ProximityEntity) => entity.id && entity.name);

		// Only allow samples when count <= 3
		const sample = Array.isArray(ch.sample) ? ch.sample.filter((x: any) => typeof x === "string") : undefined;
		if (out.channels[key].count <= 3 && sample && sample.length) {
			out.channels[key].sample = sample.slice(0, 3);
		} else {
			delete out.channels[key].sample;
		}

		if (typeof ch.lastSpeaker === "string" && out.channels[key].count > 0 && out.channels[key].count <= 3) {
			out.channels[key].lastSpeaker = ch.lastSpeaker;
		} else {
			delete out.channels[key].lastSpeaker;
		}
	}

	return out;
}

export function applyRosterDelta(current: ProximityRoster, delta: any): ProximityRoster {
	const out: ProximityRoster = JSON.parse(JSON.stringify(current ?? EMPTY_ROSTER));
	const container = delta?.payload ?? delta;
	if (!container?.channels) return out;

	for (const key of Object.keys(out.channels) as ChannelName[]) {
		const channelDelta = container.channels[key];
		if (!channelDelta) continue;

		const channel = out.channels[key];

		if (Array.isArray(channelDelta.added)) {
			for (const entity of channelDelta.added) {
				if (!entity || typeof entity !== "object") continue;
				const id = String((entity as any).id ?? "");
				const name = String((entity as any).name ?? "");
				if (!id || !name) continue;

				channel.entities = channel.entities.filter(e => e.id !== id);
				channel.entities.push({
					id,
					name,
					type:
						(entity as any).type === "player" ||
						(entity as any).type === "npc" ||
						(entity as any).type === "companion"
							? (entity as any).type
							: "npc",
					bearing: Number.isFinite(Number((entity as any).bearing)) ? Number((entity as any).bearing) : 0,
					elevation: Number.isFinite(Number((entity as any).elevation)) ? Number((entity as any).elevation) : 0,
					range: Number.isFinite(Number((entity as any).range)) ? Number((entity as any).range) : 0,
					isMachine: typeof (entity as any).isMachine === "boolean" ? (entity as any).isMachine : undefined,
				});
			}
		}

		if (Array.isArray(channelDelta.removed)) {
			for (const entityId of channelDelta.removed) {
				channel.entities = channel.entities.filter(e => e.id !== entityId);
			}
		}

		if (Array.isArray(channelDelta.updated)) {
			for (const update of channelDelta.updated) {
				const id = String((update as any)?.id ?? "");
				if (!id) continue;
				const existing = channel.entities.find(e => e.id === id);
				if (!existing) continue;

				if (Number.isFinite(Number((update as any).bearing))) {
					existing.bearing = Number((update as any).bearing);
				}
				if (Number.isFinite(Number((update as any).elevation))) {
					existing.elevation = Number((update as any).elevation);
				}
				if (Number.isFinite(Number((update as any).range))) {
					existing.range = Number((update as any).range);
				}
				if (typeof (update as any).isMachine === "boolean") {
					existing.isMachine = (update as any).isMachine;
				}
			}
		}

		if (typeof channelDelta.count === "number") {
			channel.count = Math.max(0, Math.floor(channelDelta.count));
		}

		if (Array.isArray(channelDelta.sample)) {
			const sample = channelDelta.sample.filter((x: any) => typeof x === "string");
			channel.sample = sample.slice(0, 3);
		}

		if (channelDelta.lastSpeaker !== undefined) {
			if (typeof channelDelta.lastSpeaker === "string") {
				channel.lastSpeaker = channelDelta.lastSpeaker;
			} else {
				delete channel.lastSpeaker;
			}
		}

		if (channel.count > 3 || !channel.sample?.length) {
			delete channel.sample;
		}

		if (channel.count <= 0 && channel.entities.length === 0) {
			delete channel.lastSpeaker;
		}
	}

	return out;
}
