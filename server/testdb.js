require('dotenv').config();
const { Client } = require('pg');

const client = new Client({
  connectionString: process.env.DATABASE_URL,
});

async function test() {
  try {
    await client.connect();
    const result = await client.query('SELECT NOW()');
    console.log('Database connected! Time:', result.rows[0].now);
  } catch (err) {
    console.log('Connection failed:', err.message);
  } finally {
    await client.end();
  }
}

test();