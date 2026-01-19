import { WorldModel, summarizeWorld } from "./WorldState.js";
import { ChannelName, ProximityEntity, ProximityRoster } from "./ProximityRoster.js";
import { DangerState } from "./Validator.js";

const formatEntity = (entity: ProximityEntity) =>
	`${entity.name} (${entity.type}) bearing=${entity.bearing}deg elevation=${entity.elevation}deg range=${entity.range}ft`;

export function buildPerceptionPacket(opts: {
	npcName: string;
	npcRole: string;
	world: WorldModel;
	roster: ProximityRoster;
	danger: DangerState;
	recentEvents: string[];
	memorySummary: string[];
}): string {
	const { npcName, npcRole, world, roster, danger, recentEvents, memorySummary } = opts;

	const ch = roster.channels;
	const chLine = (k: ChannelName) => {
		const c = ch[k];
		const sample = c.sample?.length ? ` [${c.sample.join(", ")}]` : "";
		return `- ${k}: ${c.count}${sample}`;
	};

	const sayEntities = ch.say.entities?.length ? ch.say.entities : [];
	const context = {
		npc: { name: npcName, role: npcRole },
		world,
		roster,
		danger,
		recentEvents: recentEvents.slice(-8),
		memorySummary: memorySummary.slice(0, 8),
		movementHelp: {
			speeds: ["walk", "jog", "run", "stop"],
			compass: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
			examples: ["Walk.N", "Jog.SE", "Run.045", "Stop"],
		},
	};

	return [
		`YOU ARE: ${npcName} (${npcRole})`,
		``,
		`WORLD (authoritative):`,
		summarizeWorld(world) || "(no world data yet)",
		``,
		`AUDIENCE:`,
		chLine("touch"),
		chLine("say"),
		chLine("shout"),
		chLine("emote"),
		chLine("see"),
		chLine("hear"),
		chLine("cfh"),
		``,
		`SPATIAL (say channel):`,
		...(sayEntities.length ? sayEntities.map(entity => `- ${formatEntity(entity)}`) : ["- (none)"]),
		``,
		`DANGER STATE: ${danger.danger ? `YES (${danger.reason ?? "unknown"})` : "NO"}`,
		``,
		`RECENT EVENTS:`,
		...(recentEvents.length ? recentEvents.slice(-8).map(e => `- ${e}`) : ["- (none)"]),
		``,
		`MEMORY SUMMARY:`,
		...(memorySummary.length ? memorySummary.slice(0, 8).map(m => `- ${m}`) : ["- (none)"]),
		``,
		`CONTEXT_JSON:`,
		JSON.stringify(context, null, 2),
		``,
		`OUTPUT RULES:`,
		`Return 1-3 lines. Each line must be exactly one of these forms:`,
		`SAY "<text>"`,
		`SHOUT "<text>"`,
		`EMOTE "<text>"`,
		`MOVE "<speed>.<direction>" (example: MOVE "Walk.N", MOVE "Run.045", MOVE "Stop")`,
		`CFH "<text>"`,
		`NOOP`,
		``,
		`IMPORTANT:`,
		`- If the relevant audience count is 0, choose NOOP for that line.`,
		`- If channel audience >= 4, speak to the crowd (no personal names).`,
		`- CFH only if DANGER STATE is YES.`,
		`- Keep outputs short; no walls of text.`,
	].join("\n");
}
