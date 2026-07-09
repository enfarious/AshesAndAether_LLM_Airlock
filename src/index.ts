import "dotenv/config";
import io from "socket.io-client";
import { EMPTY_WORLD, WorldModel } from "./airlock/WorldState.js";
import { applyRosterDelta, EMPTY_ROSTER, normalizeRoster, ProximityRoster } from "./airlock/ProximityRoster.js";
import { buildPerceptionPacket } from "./airlock/Perception.js";
import { callLLM } from "./llm/LMStudioProvider.js";
import { parseActions } from "./airlock/Actions.js";
import { validateAndGate, DangerState } from "./airlock/Validator.js";

const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:3100";
const PROTOCOL_VERSION = "1.0.0";
const AIRLOCK_KEY = process.env.AIRLOCK_SHARED_SECRET;
const AIRLOCK_ID = process.env.AIRLOCK_ID ?? "airlock-main";
const AIRLOCK_NPC_ID = process.env.AIRLOCK_NPC_ID;
const AIRLOCK_NPC_TAG = process.env.AIRLOCK_NPC_TAG;
const NPC_FALLBACK_NAME = "Old Merchant";

let world: WorldModel = { ...EMPTY_WORLD };
let roster: ProximityRoster = { ...EMPTY_ROSTER };
let danger: DangerState = { danger: false };
let recentEvents: string[] = [];
let memorySummary: string[] = [];
let lastHeading: number | undefined;
let lastSpeed: string | undefined;
let lastHumanEventAt: number | undefined;
let lastMachineEventAt: number | undefined;
let lastInboundSource: "human" | "machine" | undefined;
let llmRepliesSinceHuman = 0;
let machineCooldownIndex = 0;
let nextMachineReplyAllowedAt = 0;
let airlockSessionId: string | undefined;
let inhabitId: string | undefined;
let inhabitNpcId: string | undefined;
let inhabitDisplayName: string | undefined;

const normalizeName = (value: string | undefined) =>
	(value ?? "")
		.toLowerCase()
		.replace(/\s+/g, "")
		.trim();

const countHumanPlayers = (entities: Array<{ type: string; isMachine?: boolean }> | undefined) =>
	Array.isArray(entities)
		? entities.filter(entity => entity.type === "player" && entity.isMachine !== true).length
		: 0;

const HUMAN_ENGAGEMENT_WINDOW_MS = 90_000;
const MACHINE_COOLDOWNS_MS = [10_000, 30_000, 60_000, 180_000];
const RECONNECT_BASE_MS = 5_000;
const RECONNECT_STEP_ATTEMPTS = 3;
const RECONNECT_MAX_MS = 300_000;
const PROXIMITY_WATCHDOG_MS = 10 * 60_000;
const PROXIMITY_QUERY_RADIUS = Number(process.env.AIRLOCK_PROXIMITY_RADIUS ?? 50);

let lastProximityUpdateAt: number | undefined;
let lastProximityQueryAt: number | undefined;

const findEntity = (senderId: string | undefined, senderName: string | undefined) => {
	const channels = Object.values(roster.channels);
	for (const channel of channels) {
		for (const entity of channel.entities ?? []) {
			if (senderId && entity.id === senderId) return entity;
			if (senderName && normalizeName(entity.name) === normalizeName(senderName)) return entity;
		}
	}
	return undefined;
};

const classifySender = (entity: { type: string; isMachine?: boolean } | undefined) => {
	if (!entity) return undefined;
	if (entity.isMachine === true) return "machine";
	if (entity.type !== "player") return "machine";
	return "human";
};

const allowMachineResponse = () => {
	const now = Date.now();
	if (llmRepliesSinceHuman < 2) {
		llmRepliesSinceHuman += 1;
		return true;
	}

	if (now < nextMachineReplyAllowedAt) return false;

	const idx = Math.min(machineCooldownIndex, MACHINE_COOLDOWNS_MS.length - 1);
	const cooldown = MACHINE_COOLDOWNS_MS[idx] ?? MACHINE_COOLDOWNS_MS[MACHINE_COOLDOWNS_MS.length - 1] ?? 0;
	nextMachineReplyAllowedAt = now + cooldown;
	machineCooldownIndex += 1;
	llmRepliesSinceHuman += 1;
	return true;
};

let reconnectAttempts = 0;
let reconnectTimer: NodeJS.Timeout | undefined;

const clearReconnectTimer = () => {
	if (reconnectTimer) clearTimeout(reconnectTimer);
	reconnectTimer = undefined;
};

const computeReconnectDelay = (attempt: number) => {
	const tier = Math.floor((attempt - 1) / RECONNECT_STEP_ATTEMPTS);
	const delay = RECONNECT_BASE_MS * Math.pow(2, tier);
	return Math.min(delay, RECONNECT_MAX_MS);
};

const scheduleReconnect = (reason: string) => {
	if (reconnectTimer) return;
	reconnectAttempts += 1;
	const delay = computeReconnectDelay(reconnectAttempts);
	console.warn(
		`[AIRLOCK] reconnect scheduled in ${Math.round(delay / 1000)}s (attempt ${reconnectAttempts}, reason=${reason})`
	);
	reconnectTimer = setTimeout(() => {
		reconnectTimer = undefined;
		socket.connect();
	}, delay);
};

const socket = io(SERVER_URL, { transports: ["websocket"], reconnection: false });

console.log(
	`[AIRLOCK] config server=${SERVER_URL} key=${AIRLOCK_KEY ? "set" : "missing"} id=${AIRLOCK_ID}`
);

function pushEvent(e: string) {
	recentEvents.push(e);
	if (recentEvents.length > 50) recentEvents = recentEvents.slice(-50);
}

function markProximityUpdate() {
	lastProximityUpdateAt = Date.now();
}

function requestProximity(reason: string) {
	if (!socket.connected) return;
	if (!inhabitNpcId) return;
	const now = Date.now();
	if (lastProximityQueryAt && now - lastProximityQueryAt < PROXIMITY_WATCHDOG_MS) return;
	lastProximityQueryAt = now;
	socket.emit("get_proximity", {
		entityId: inhabitNpcId,
		radius: Number.isFinite(PROXIMITY_QUERY_RADIUS) ? PROXIMITY_QUERY_RADIUS : 50,
	});
	pushEvent(`get_proximity (${reason})`);
}

setInterval(() => {
	const now = Date.now();
	if (!socket.connected) return;
	if (!inhabitNpcId) return;

	if (!lastProximityUpdateAt) {
		requestProximity("no_updates");
		return;
	}

	if (now - lastProximityUpdateAt >= PROXIMITY_WATCHDOG_MS) {
		requestProximity("stale_updates");
	}
}, 30_000);

// --- Connect flow ---
socket.on("connect", () => {
	reconnectAttempts = 0;
	clearReconnectTimer();
	pushEvent("connected");
	socket.emit("handshake", {
		protocolVersion: PROTOCOL_VERSION,
		clientType: "text",
		clientVersion: "0.1.0",
		capabilities: { graphics: false, audio: false, input: ["keyboard"], maxUpdateRate: 1 },
	});
});

socket.on("handshake_ack", (data: any) => {
	pushEvent(`handshake_ack compatible=${data?.compatible}`);
	if (!data?.compatible) return socket.disconnect();

	socket.emit("auth", {
		method: "airlock",
		airlockKey: AIRLOCK_KEY,
		airlockId: AIRLOCK_ID,
		clientVersion: "0.1.0",
		capabilities: { llm: true, multiSession: false },
	});
});

/** Retry counter for inhabit attempts.  Reset on success/revoke. */
let inhabitRetries = 0;
const MAX_INHABIT_RETRIES = 6;
const INHABIT_RETRY_BASE_MS = 1500;

function requestInhabit(): void {
	if (!airlockSessionId) {
		pushEvent("requestInhabit aborted — no airlockSessionId");
		return;
	}
	socket.emit("inhabit_request", {
		airlockSessionId,
		npcId: AIRLOCK_NPC_ID,
		npcTag: AIRLOCK_NPC_TAG,
		intent: "companion",
	});
}

socket.on("auth_success", (data: any) => {
	pushEvent("auth_success");

	airlockSessionId = data?.airlockSessionId;
	if (!airlockSessionId) {
		pushEvent("auth_success missing airlockSessionId");
		return;
	}

	inhabitRetries = 0;
	requestInhabit();
});

socket.on("world_entry", async (data: any) => {
	pushEvent("world_entry");

	// This depends on your world_entry payload shape; adjust mapping as needed.
	world = {
		zoneId: data?.zone?.id ?? data?.zoneId,
		zoneName: data?.zone?.name ?? data?.zoneName ?? "Unknown",
		description: data?.zone?.description ?? data?.zoneDescription,
		timeOfDay: data?.environment?.time ?? data?.timeOfDay,
		weather: data?.environment?.weather ?? data?.weather,
		lighting: data?.environment?.lighting ?? data?.lighting,
		exits: data?.exits ?? [],
		entities: data?.nearby?.entities ?? data?.entities ?? [],
		heading: typeof data?.character?.heading === "number" ? data.character.heading : undefined,
		currentSpeed: typeof data?.character?.currentSpeed === "string" ? data.character.currentSpeed : undefined,
		availableDirections: Array.isArray(data?.textMovement?.availableDirections)
			? data.textMovement.availableDirections
			: undefined,
	};

	if (typeof world.heading === "number") lastHeading = world.heading;
	if (world.currentSpeed) lastSpeed = world.currentSpeed;

	await thinkOnce();
});

let inhabitPingTimer: ReturnType<typeof setInterval> | undefined;

socket.on("inhabit_granted", (data: any) => {
	const payload = data?.payload ?? data;
	inhabitId = payload?.inhabitId;
	inhabitNpcId = payload?.npcId;
	inhabitDisplayName = payload?.displayName;
	inhabitRetries = 0;
	pushEvent(`inhabit_granted ${inhabitDisplayName ?? inhabitNpcId ?? "unknown"}`);

	// Keep the inhabit alive — ping every 60 seconds (TTL is 2 min per ping)
	if (inhabitPingTimer) clearInterval(inhabitPingTimer);
	inhabitPingTimer = setInterval(() => {
		if (inhabitId && socket.connected) {
			socket.emit("inhabit_ping", { inhabitId });
		}
	}, 60_000);
});

socket.on("inhabit_denied", (data: any) => {
	const reason = data?.payload?.reason ?? data?.reason ?? "unknown";
	pushEvent(`inhabit_denied ${reason}`);
	// Common causes are transient — zone server still initialising, NPC
	// registry not yet populated, etc.  Back off and retry a few times so a
	// flaky startup doesn't leave the NPC missing for the whole session.
	if (inhabitRetries < MAX_INHABIT_RETRIES) {
		inhabitRetries++;
		const delay = INHABIT_RETRY_BASE_MS * inhabitRetries;
		pushEvent(`inhabit retry ${inhabitRetries}/${MAX_INHABIT_RETRIES} in ${delay}ms`);
		setTimeout(requestInhabit, delay);
	} else {
		pushEvent(`inhabit gave up after ${MAX_INHABIT_RETRIES} retries`);
	}
});

socket.on("inhabit_revoked", (data: any) => {
	pushEvent(`inhabit_revoked ${data?.payload?.reason ?? data?.reason ?? "unknown"}`);
	inhabitId = undefined;
	inhabitNpcId = undefined;
	inhabitDisplayName = undefined;
	if (inhabitPingTimer) { clearInterval(inhabitPingTimer); inhabitPingTimer = undefined; }

	// Try to re-inhabit after a short delay so a transient zone restart
	// doesn't permanently drop the NPC from the world.
	inhabitRetries = 0;
	setTimeout(requestInhabit, 2000);
});

// New message type you’re proposing
socket.on("proximity_roster", async (data: any) => {
	roster = normalizeRoster(data);
	if (typeof data?.payload?.dangerState === "boolean") {
		danger = { danger: data.payload.dangerState, reason: "proximity_roster" };
	} else if (typeof data?.dangerState === "boolean") {
		danger = { danger: data.dangerState, reason: "proximity_roster" };
	}
	markProximityUpdate();
	pushEvent(`proximity_roster say=${roster.channels.say.count} shout=${roster.channels.shout.count}`);
	await thinkOnce();
});

socket.on("proximity_roster_delta", async (data: any) => {
	roster = applyRosterDelta(roster, data);
	const dangerState = data?.payload?.dangerState ?? data?.dangerState;
	if (typeof dangerState === "boolean") {
		danger = { danger: dangerState, reason: "proximity_roster_delta" };
	}
	markProximityUpdate();
	pushEvent(`proximity_roster_delta say=${roster.channels.say.count} shout=${roster.channels.shout.count}`);
	await thinkOnce();
});

socket.on("proximity_data", (data: any) => {
	if (data?.nearby) {
		markProximityUpdate();
		pushEvent(`proximity_data count=${Array.isArray(data.nearby) ? data.nearby.length : 0}`);
	}
});

// Optional future message
socket.on("danger_state", (data: any) => {
	danger = { danger: !!data?.danger, reason: data?.reason };
	pushEvent(`danger_state=${danger.danger ? "YES" : "NO"}`);
});

/** Returns true if the message was recorded, false if filtered (self-message, empty, etc.). */
const recordCommunication = (data: any): boolean => {
	const channel = data?.channel ?? data?.type ?? "say";
	const sender = data?.sender ?? data?.senderName ?? "unknown";
	const senderId = data?.senderId;
	if (senderId && inhabitNpcId && senderId === inhabitNpcId) return false;
	if (inhabitDisplayName && normalizeName(sender) === normalizeName(inhabitDisplayName)) return false;
	const message = data?.message ?? data?.content ?? "";
	if (!message) return false;

	const entity = findEntity(senderId, sender);
	const senderKind = classifySender(entity);
	if (senderKind === "human") {
		lastHumanEventAt = Date.now();
		lastInboundSource = "human";
		llmRepliesSinceHuman = 0;
		machineCooldownIndex = 0;
		nextMachineReplyAllowedAt = 0;
	} else if (senderKind === "machine") {
		lastMachineEventAt = Date.now();
		lastInboundSource = "machine";
	}
	pushEvent(`chat ${channel} ${sender}: ${message}`);
	return true;
};

socket.on("chat", (data: any) => {
	recordCommunication(data);
});

socket.on("communication", (data: any) => {
	recordCommunication(data);
});

// Batched digest — gateway groups multiple player messages and sends them at once
socket.on("communication_digest", async (data: any) => {
	const messages = data?.messages;
	if (!Array.isArray(messages) || messages.length === 0) return;
	let recorded = 0;
	for (const msg of messages) {
		if (recordCommunication(msg)) recorded++;
	}
	// Only think if at least one non-self message was recorded
	if (recorded > 0) await thinkOnce();
});

async function thinkOnce() {
	// Don't spam: only think if there is someone to interact with OR you have queued events
	const anyoneAround =
		roster.channels.say.count +
		roster.channels.shout.count +
		roster.channels.emote.count +
		roster.channels.cfh.count >
		0;

	const playersInSay = countHumanPlayers(roster.channels.say.entities);

	if (!anyoneAround && recentEvents.length < 1) return;
	if (playersInSay === 0) return;
	if (
		roster.channels.say.count === 1 &&
		normalizeName(roster.channels.say.sample?.[0]) === normalizeName(inhabitDisplayName ?? NPC_FALLBACK_NAME)
	) {
		return;
	}

	const now = Date.now();
	if (lastHumanEventAt && now - lastHumanEventAt > HUMAN_ENGAGEMENT_WINDOW_MS) {
		return;
	}

	const noRecentHuman =
		!lastHumanEventAt || (lastMachineEventAt && lastMachineEventAt > lastHumanEventAt);
	if (lastInboundSource === "machine" && noRecentHuman) {
		if (!allowMachineResponse()) return;
	}

	const prompt = buildPerceptionPacket({
		npcName: inhabitDisplayName ?? NPC_FALLBACK_NAME,
		npcRole: "Shopkeeper",
		world,
		roster,
		danger,
		recentEvents,
		memorySummary,
	});

	let raw: string;
	try {
		raw = await callLLM(prompt);
	} catch (err: any) {
		console.error(`[thinkOnce] LLM call failed: ${err?.message ?? err}`);
		return;
	}
	const actions = parseActions(raw);

	const MAX_ACTIONS = 3;
	let emitted = 0;

	if (!inhabitId) return;

	for (const action of actions) {
		if (emitted >= MAX_ACTIONS) break;
		const gated = validateAndGate(action, roster, danger);

		// TODO: Translate action -> server protocol message(s)
		switch (gated.type) {
			case "MOVE": {
				const payload = parseMoveDirective(gated.direction);
				if (payload) {
					socket.emit("move", { ...payload, timestamp: Date.now() });
					pushEvent(`move ${payload.method} ${payload.speed}`);
					emitted += 1;
				} else {
					pushEvent(`move ignored (${gated.direction})`);
				}
				break;
			}
			case "SAY":
			case "SHOUT":
			case "EMOTE":
			case "CFH": {
				const channel = gated.type.toLowerCase();
				const maxLen = channel === "cfh" ? 100 : channel === "shout" ? 200 : channel === "emote" ? 300 : 500;
				const message = gated.text.slice(0, maxLen).trim();
				if (!message) break;
				socket.emit("inhabit_chat", { inhabitId, channel, message, timestamp: Date.now() });
				pushEvent(`chat out ${channel}`);
				emitted += 1;
				break;
			}
			default:
				break;
		}
	}
}

function parseMoveDirective(input: string):
	| { method: "heading"; speed: string; heading?: number }
	| { method: "compass"; speed: string; compass: string }
	| null {
	const raw = (input ?? "").trim();
	if (!raw) return null;

	const normalized = raw.replace(/\s+/g, " ").trim();
	const parts = normalized.split(/[.\s]/).filter(Boolean);
	const speedToken = parts[0]?.toLowerCase();
	const directionToken = parts[1]?.toUpperCase();

	const speed = speedToken && ["walk", "jog", "run", "stop"].includes(speedToken) ? speedToken : undefined;
	const direction = directionToken ?? (speed ? undefined : parts[0]?.toUpperCase());

	if ((speed ?? direction)?.toLowerCase() === "stop") {
		return {
			method: "heading",
			speed: "stop",
			...(typeof lastHeading === "number" ? { heading: lastHeading } : {}),
		};
	}

	if (!direction) {
		if (speed && typeof lastHeading === "number") {
			return { method: "heading", speed, heading: lastHeading };
		}
		return null;
	}

	const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
	if (compass.includes(direction)) {
		return { method: "compass", speed: speed ?? "walk", compass: direction };
	}

	const asNumber = Number(direction);
	if (Number.isFinite(asNumber)) {
		const heading = ((asNumber % 360) + 360) % 360;
		return { method: "heading", speed: speed ?? "walk", heading };
	}

	return null;
}

socket.on("disconnect", (reason) => {
	console.warn("Disconnected:", reason);
	scheduleReconnect(reason);
});

socket.on("connect_error", (err: any) => {
	console.error("Connection error:", err?.message ?? err);
	scheduleReconnect(err?.message ?? "connect_error");
});

// Cross-service shutdown — gateway publishes SYSTEM_SHUTDOWN_COMMIT to the
// `system:shutdown` Redis channel at T=0 of an admin /shutdown. We disconnect
// the airlock socket cleanly and exit so the server's connection cleanup runs.
// Separate redis client so this stays alive even if other airlock subsystems
// are mid-teardown.
(async () => {
	try {
		const { createClient } = await import("redis");
		const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
		const shutdownClient = createClient({ url: REDIS_URL });
		shutdownClient.on("error", (err) => console.error("[AIRLOCK] shutdown-subscriber redis error", err));
		await shutdownClient.connect();
		await shutdownClient.subscribe("system:shutdown", async (raw: string) => {
			try {
				const msg = JSON.parse(raw) as { type?: string; payload?: { reason?: string } };
				if (msg.type !== "system_shutdown_commit") return;
				console.warn("[AIRLOCK] system shutdown received — tearing down", msg.payload?.reason);
				try { socket.disconnect(); } catch { /* ignore */ }
				try { await shutdownClient.quit(); } catch { /* ignore */ }
				process.exit(0);
			} catch (err) {
				console.error("[AIRLOCK] failed to parse system shutdown message", err);
			}
		});
		console.info("[AIRLOCK] subscribed to system:shutdown");
	} catch (err) {
		console.error("[AIRLOCK] failed to set up shutdown subscriber", err);
	}
})();
