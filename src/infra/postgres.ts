import pg from "pg";

const { Pool } = pg;

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
	throw new Error("DATABASE_URL is required for Postgres access.");
}

export const pgPool = new Pool({
	connectionString: DATABASE_URL,
});
