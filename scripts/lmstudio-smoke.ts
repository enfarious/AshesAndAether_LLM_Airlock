import "dotenv/config";
import { callLLM } from "../src/llm/LMStudioProvider.js";

const promptOverride = process.argv.slice(2).join(" ").trim();
const defaultPrompt =
	"You are a diagnostic assistant for the World of Darkness Airlock. Reply with a short confirmation that you can receive prompts.";

const envOr = (...keys: string[]) => {
	for (const key of keys) {
		const value = process.env[key];
		if (value && value.trim()) return value.trim();
	}
	return undefined;
};

async function main() {
	console.log("LLM Smoke Test");
	console.log("===============");
	const messageFormat = envOr("LLM_MESSAGE_FORMAT", "LMSTUDIO_MESSAGE_FORMAT") ?? "prompt";
	const isChat = ["chat", "chat-completions", "chat_completions"].includes(messageFormat.toLowerCase());
	const pathDefault = isChat ? "/v1/chat/completions" : "/v1/completions";
	console.log(
		"Endpoint:",
		envOr("LLM_URL", "LLM_BASE_URL", "LMSTUDIO_URL") ?? "http://127.0.0.1:11434"
	);
	console.log("Path:", envOr("LLM_PATH", "LMSTUDIO_PATH") ?? pathDefault);
	console.log("Message format:", messageFormat);
	console.log("Model:", envOr("LLM_MODEL", "LMSTUDIO_MODEL") ?? "llama-3b-chat");
	console.log("");

	const prompt = promptOverride || defaultPrompt;
	console.log("Prompt:", prompt);

	try {
		const response = await callLLM(prompt);
		console.log("");
		console.log("OK: LLM responded");
		console.log(response);
	} catch (error) {
		console.error("");
		console.error("FAIL: LLM smoke test failed");
		console.error(error);
		process.exitCode = 1;
	}
}

main();
