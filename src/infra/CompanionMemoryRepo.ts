import { Pool } from "pg";
import { CompanionMemoryRecord } from "../airlock/memory/types.js";

type RepoOptions = {
	tableName?: string;
};

const DEFAULT_TABLE = "CompanionMemory";

export class CompanionMemoryRepo {
	private pool: Pool;
	private tableName: string;

	constructor(pool: Pool, options?: RepoOptions) {
		this.pool = pool;
		this.tableName = options?.tableName ?? DEFAULT_TABLE;
	}

	async findByCompanionId(companionId: string): Promise<CompanionMemoryRecord | null> {
		const table = this.tableName;
		const sql = `
			SELECT "companionId", "interactions", "dispositionSummary", "knownFacts"
			FROM "${table}"
			WHERE "companionId" = $1
			LIMIT 1
		`;
		const result = await this.pool.query(sql, [companionId]);
		const row = result.rows[0];
		if (!row) return null;

		return {
			companionId: String(row.companionId),
			interactions: Array.isArray(row.interactions) ? row.interactions : [],
			dispositionSummary: typeof row.dispositionSummary === "object" && row.dispositionSummary ? row.dispositionSummary : {},
			knownFacts: Array.isArray(row.knownFacts) ? row.knownFacts : [],
		};
	}

	async upsert(record: CompanionMemoryRecord): Promise<void> {
		const table = this.tableName;
		const sql = `
			INSERT INTO "${table}" ("companionId", "interactions", "dispositionSummary", "knownFacts", "syncedToRedisAt")
			VALUES ($1, $2::jsonb, $3::jsonb, $4, $5)
			ON CONFLICT ("companionId") DO UPDATE
			SET "interactions" = EXCLUDED."interactions",
				"dispositionSummary" = EXCLUDED."dispositionSummary",
				"knownFacts" = EXCLUDED."knownFacts",
				"syncedToRedisAt" = EXCLUDED."syncedToRedisAt"
		`;
		const params = [
			record.companionId,
			JSON.stringify(record.interactions ?? []),
			JSON.stringify(record.dispositionSummary ?? {}),
			record.knownFacts ?? [],
			new Date(),
		];
		await this.pool.query(sql, params);
	}
}
