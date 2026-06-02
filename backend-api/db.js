const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgrespassword123',
  database: process.env.DB_NAME || 'metadata_db',
  port: 5432,
});

let isConnected = false;

async function checkDbConnection(retries = 10, delay = 3000) {
  for (let i = 0; i < retries; i++) {
    try {
      const client = await pool.connect();
      console.log('Backend API successfully connected to PostgreSQL');
      client.release();
      isConnected = true;
      return true;
    } catch (err) {
      console.error(`PostgreSQL connection failed (attempt ${i + 1}/${retries}): ${err.message}. Retrying in ${delay / 1000}s...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  console.warn('Could not connect to PostgreSQL. Running in fallback memory mode for local testing.');
  return false;
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  checkDbConnection: () => checkDbConnection(),
  getPool: () => pool,
  isConnected: () => isConnected
};
