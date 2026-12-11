import 'dotenv/config';
import pg from 'pg';

pg.types.setTypeParser(20, (value) => Number(value));

export default new pg.Pool({ connectionString: process.env.DATABASE_URL });