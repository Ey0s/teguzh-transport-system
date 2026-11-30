import pool from '../src/config/db.js';

async function main() {
  const routesCols = await pool.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'routes'");
  const schedCols = await pool.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'schedules'");
  const tripsCols = await pool.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'trips'");
  
  console.log('routes:', routesCols.rows.map(r => `${r.column_name} (${r.data_type})`));
  console.log('schedules:', schedCols.rows.map(r => `${r.column_name} (${r.data_type})`));
  console.log('trips:', tripsCols.rows.map(r => `${r.column_name} (${r.data_type})`));

  const companies = await pool.query("SELECT id, company_name FROM bus_companies");
  console.log('companies:', companies.rows);

  const buses = await pool.query("SELECT id, plate_number, company_id FROM buses");
  console.log('buses:', buses.rows);

  const drivers = await pool.query("SELECT id, full_name, company_id FROM drivers");
  console.log('drivers:', drivers.rows);

  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
