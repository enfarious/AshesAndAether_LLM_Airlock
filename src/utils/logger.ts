import pino from "pino";

const pretty = process.env.LOG_PRETTY === "true";

export const log = pino(
	{
		level: process.env.LOG_LEVEL ?? "info",
		base: { service: "wod-airlock" }
	},
	pretty
		? (await import("pino-pretty")).default({
			colorize: true,
			translateTime: "SYS:standard",
			ignore: "pid,hostname"
		})
		: undefined
);
