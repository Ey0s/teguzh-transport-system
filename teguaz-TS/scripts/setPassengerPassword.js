import pool from '../src/config/db.js';
import { hashPassword } from '../src/utils/security.js';

async function main() {
  const email = 'eyosyasyoseph@gmail.com';
  const newHash = await hashPassword('Password123!');
  
  await pool.query('UPDATE users SET password_hash = $1 WHERE email = $2', [newHash, email]);
  console.log(`Successfully updated password for ${email} to Password123!`);

  // Ensure passenger record exists
  const userRes = await pool.query('SELECT id, role FROM users WHERE email = $1', [email]);
  if (userRes.rows[0]) {
    const userId = userRes.rows[0].id;
    const passRes = await pool.query('SELECT id FROM passengers WHERE user_id = $1', [userId]);
    if (passRes.rows.length === 0) {
      await pool.query('INSERT INTO passengers (user_id) VALUES ($1)', [userId]);
      console.log(`Created missing passenger row for user ${userId}`);
    } else {
      console.log(`Passenger record already exists: ${passRes.rows[0].id}`);
    }
  }

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
