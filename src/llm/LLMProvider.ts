export type LLMResult = {
	text: string;
	ms: number;
	provider: string;
	model?: string;
};

export interface LLMProvider {
	generate(prompt: string): Promise<LLMResult>;
}
