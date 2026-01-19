export type WorldModel = {
	zoneName?: string;
	zoneId?: string;
	description?: string;
	timeOfDay?: string;
	weather?: string;
	lighting?: string;
	exits?: Array<{ direction: string; name?: string; description?: string }>;
	entities?: Array<{ id: string; name: string; kind?: string; description?: string }>;
	heading?: number;
	currentSpeed?: string;
	availableDirections?: string[];
};

export const EMPTY_WORLD: WorldModel = {};

export function summarizeWorld(world: WorldModel): string {
	const lines: string[] = [];
	if (world.zoneName) lines.push(`Location: ${world.zoneName}`);
	const env = [world.weather, world.timeOfDay, world.lighting].filter(Boolean).join(" | ");
	if (env) lines.push(`Environment: ${env}`);

	if (world.entities?.length) {
		const shown = world.entities.slice(0, 8).map(e => `- ${e.name}${e.kind ? ` (${e.kind})` : ""}`);
		lines.push(`Nearby entities:\n${shown.join("\n")}${world.entities.length > 8 ? `\n...and ${world.entities.length - 8} more` : ""}`);
	}

	if (world.exits?.length) {
		const ex = world.exits.map(x => `[${x.direction}] ${x.name ?? ""}`.trim());
		lines.push(`Exits: ${ex.join(", ")}`);
	}

	if (typeof world.heading === "number") {
		const speed = world.currentSpeed ? ` ${world.currentSpeed}` : "";
		lines.push(`Heading: ${world.heading}${speed}`);
	}

	if (world.availableDirections?.length) {
		lines.push(`Available directions: ${world.availableDirections.join(", ")}`);
	}

	return lines.join("\n");
}
