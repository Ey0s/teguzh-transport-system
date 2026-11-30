import pool from '../src/config/db.js';
import { generateToken } from '../src/utils/security.js';

async function testRoles() {
  const { rows: users } = await pool.query('SELECT id, email, role, company_id FROM users');
  console.log('Registered Users:', users);

  const superAdmin = users.find(u => u.role === 'SUPER_ADMIN');
  const companyAdmin = users.find(u => u.role === 'COMPANY_ADMIN');
  const passenger = users.find(u => u.role === 'PASSENGER');

  const { rows: trips } = await pool.query(`
    SELECT t.id, t.trip_status, b.company_id, c.company_name
    FROM trips t
    JOIN buses b ON t.bus_id = b.id
    JOIN bus_companies c ON b.company_id = c.id
    LIMIT 5
  `);
  console.log('Sample Trips:', trips.map(t => ({ id: t.id, company: t.company_name, company_id: t.company_id })));

  if (superAdmin) {
    const token = generateToken({ id: superAdmin.id, email: superAdmin.email, role: 'SUPER_ADMIN' });
    const res = await fetch(`http://localhost:5000/api/v1/trips/${trips[0].id}/tracking`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('Super Admin can track any trip? Status:', res.status);
  }

  if (companyAdmin) {
    const token = generateToken({ id: companyAdmin.id, email: companyAdmin.email, role: 'COMPANY_ADMIN', companyId: companyAdmin.company_id });
    
    // Own company trip
    const ownTrip = trips.find(t => t.company_id === companyAdmin.company_id);
    if (ownTrip) {
      const res = await fetch(`http://localhost:5000/api/v1/trips/${ownTrip.id}/tracking`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      console.log('Company Admin can track own trip? Status:', res.status);
    }

    // Other company trip
    const otherTrip = trips.find(t => t.company_id !== companyAdmin.company_id);
    if (otherTrip) {
      const res = await fetch(`http://localhost:5000/api/v1/trips/${otherTrip.id}/tracking`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      console.log('Company Admin tracking other company trip (expected 403)? Status:', res.status);
    }
  }

  process.exit(0);
}

testRoles().catch(err => {
  console.error(err);
  process.exit(1);
});
