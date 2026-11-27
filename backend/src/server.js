require('dotenv').config();

const cors = require('cors');
const express = require('express');
const pool = require('./db');

const app = express();
const port = Number(process.env.PORT || 4000);
const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '20kb' }));

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

function asClinic(row) {
  let serviceArea = null;
  if (typeof row.service_area_geojson === 'string') {
    try {
      serviceArea = JSON.parse(row.service_area_geojson);
    } catch (error) {
      throw new Error(`Invalid service area geometry for clinic ${row.clinic_id}: ${error.message}`);
    }
  } else if (row.service_area_geojson && typeof row.service_area_geojson === 'object') {
    serviceArea = row.service_area_geojson;
  } else if (row.service_area_geojson != null) {
    throw new Error(`Unsupported service area geometry for clinic ${row.clinic_id}.`);
  }
  return {
    clinicId: row.clinic_id,
    name: row.clinic_name,
    address: row.address,
    phone: row.phone,
    emergency24h: Boolean(row.emergency_24h),
    longitude: row.longitude,
    latitude: row.latitude,
    serviceArea,
    vetCount: Number(row.vet_count || 0),
    specializations: row.specializations ? row.specializations.split('||') : [],
    distanceKm: row.distance_km == null ? null : Number(row.distance_km)
  };
}

app.get('/api/health', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    next(error);
  }
});

app.get('/api/clinics', async (req, res, next) => {
  try {
    const { search, specialization, emergency24h, lat, lng, radiusKm } = req.query;
    const hasLat = lat !== undefined && lat !== '';
    const hasLng = lng !== undefined && lng !== '';
    if (hasLat !== hasLng) throw httpError(400, 'Parameter lat dan lng wajib dikirim berpasangan.');

    let coordinates = null;
    if (hasLat) {
      const latitude = Number(lat);
      const longitude = Number(lng);
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
        || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw httpError(400, 'Koordinat latitude/longitude berada di luar rentang yang valid.');
      }
      coordinates = { latitude, longitude };
    }

    const radius = radiusKm === undefined ? 50 : Number(radiusKm);
    if (!Number.isFinite(radius) || radius <= 0 || radius > 500) {
      throw httpError(400, 'radiusKm harus lebih dari 0 dan maksimal 500.');
    }

    const values = [];
    const filters = [];
    const locationWkt = coordinates
      ? `ST_GeomFromText('POINT(${coordinates.longitude} ${coordinates.latitude})')`
      : null;

    if (search) {
      const term = `%${String(search).trim()}%`;
      filters.push('(c.clinic_name LIKE ? OR c.address LIKE ? OR EXISTS (SELECT 1 FROM vets sv WHERE sv.vet_name LIKE ? AND EXISTS (SELECT 1 FROM vet_schedules ss WHERE ss.vet_id = sv.vet_id AND ss.clinic_id = c.clinic_id)))');
      values.push(term, term, term);
    }
    if (specialization) {
      filters.push('EXISTS (SELECT 1 FROM vets fv JOIN vet_schedules fs ON fs.vet_id = fv.vet_id WHERE fs.clinic_id = c.clinic_id AND fv.specialization = ?)');
      values.push(String(specialization));
    }
    if (emergency24h === 'true') filters.push('c.emergency_24h = 1');
    if (coordinates) {
      filters.push(`ST_Distance_Sphere(c.location, ${locationWkt}) <= ?`);
      values.push(radius * 1000);
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const distanceSelect = coordinates
      ? `, ST_Distance_Sphere(c.location, ${locationWkt}) / 1000 AS distance_km`
      : ', NULL AS distance_km';
    const orderBy = coordinates
      ? 'ORDER BY distance_km ASC, c.emergency_24h DESC, c.clinic_name ASC'
      : 'ORDER BY c.emergency_24h DESC, c.clinic_name ASC';

    const [rows] = await pool.query(
      `SELECT c.clinic_id, c.clinic_name, c.address, c.phone, c.emergency_24h,
        ST_X(c.location) AS longitude, ST_Y(c.location) AS latitude,
        ST_AsGeoJSON(c.service_area) AS service_area_geojson,
        COUNT(DISTINCT v.vet_id) AS vet_count,
        GROUP_CONCAT(DISTINCT v.specialization ORDER BY v.specialization SEPARATOR '||') AS specializations
        ${distanceSelect}
       FROM clinics c
       LEFT JOIN vet_schedules s ON s.clinic_id = c.clinic_id
       LEFT JOIN vets v ON v.vet_id = s.vet_id
       ${where}
       GROUP BY c.clinic_id, c.clinic_name, c.address, c.phone, c.emergency_24h, c.location, c.service_area
       ${orderBy}`,
      values
    );
    res.json({ clinics: rows.map(asClinic) });
  } catch (error) {
    next(error);
  }
});

app.get('/api/clinics/:clinicId', async (req, res, next) => {
  try {
    const clinicId = Number(req.params.clinicId);
    if (!Number.isInteger(clinicId) || clinicId < 1) throw httpError(400, 'ID klinik tidak valid.');

    const [clinics] = await pool.execute(
      `SELECT c.clinic_id, c.clinic_name, c.address, c.phone, c.emergency_24h,
        ST_X(c.location) AS longitude, ST_Y(c.location) AS latitude,
        ST_AsGeoJSON(c.service_area) AS service_area_geojson,
        COUNT(DISTINCT v.vet_id) AS vet_count,
        GROUP_CONCAT(DISTINCT v.specialization ORDER BY v.specialization SEPARATOR '||') AS specializations,
        NULL AS distance_km
       FROM clinics c
       LEFT JOIN vet_schedules s ON s.clinic_id = c.clinic_id
       LEFT JOIN vets v ON v.vet_id = s.vet_id
       WHERE c.clinic_id = ?
       GROUP BY c.clinic_id, c.clinic_name, c.address, c.phone, c.emergency_24h, c.location, c.service_area`,
      [clinicId]
    );
    if (!clinics.length) throw httpError(404, 'Klinik tidak ditemukan.');

    const [rows] = await pool.execute(
      `SELECT v.vet_id, v.vet_name, v.specialization, s.day_of_week, s.open_time, s.close_time
       FROM vet_schedules s
       JOIN vets v ON v.vet_id = s.vet_id
       WHERE s.clinic_id = ?
       ORDER BY v.vet_name, FIELD(s.day_of_week, 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'), s.open_time`,
      [clinicId]
    );
    const vetsById = new Map();
    for (const row of rows) {
      if (!vetsById.has(row.vet_id)) {
        vetsById.set(row.vet_id, {
          vetId: row.vet_id,
          name: row.vet_name,
          specialization: row.specialization,
          schedules: []
        });
      }
      vetsById.get(row.vet_id).schedules.push({
        dayOfWeek: row.day_of_week,
        openTime: row.open_time,
        closeTime: row.close_time
      });
    }

    res.json({ clinic: asClinic(clinics[0]), vets: [...vetsById.values()] });
  } catch (error) {
    next(error);
  }
});

app.get('/api/specializations', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT DISTINCT v.specialization
       FROM vets v
       JOIN vet_schedules s ON s.vet_id = v.vet_id
       WHERE v.specialization IS NOT NULL AND v.specialization <> ''
       ORDER BY v.specialization`
    );
    res.json({ specializations: rows.map((row) => row.specialization) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/appointments', asyncRoute(async (req, res, next) => {
  const {
    fullName, phoneNumber, clinicId, vetId, petName, petType, visitDate
  } = req.body || {};
  const clinic = Number(clinicId);
  const vet = Number(vetId);
  const name = typeof fullName === 'string' ? fullName.trim() : '';
  const phone = typeof phoneNumber === 'string' ? phoneNumber.trim() : '';
  const pet = typeof petName === 'string' ? petName.trim() : '';
  const type = typeof petType === 'string' ? petType.trim() : '';
  const match = typeof visitDate === 'string'
    ? visitDate.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/)
    : null;

  if (name.length < 2 || name.length > 100) throw httpError(400, 'Nama harus terdiri dari 2-100 karakter.');
  if (!/^[+0-9() .-]{8,15}$/.test(phone)) throw httpError(400, 'Masukkan nomor telepon valid (8-15 digit/karakter telepon).');
  if (!Number.isInteger(clinic) || clinic < 1 || !Number.isInteger(vet) || vet < 1) throw httpError(400, 'Pilih klinik dan dokter hewan.');
  if (pet.length < 1 || pet.length > 50) throw httpError(400, 'Nama hewan wajib diisi (maksimal 50 karakter).');
  if (type.length < 1 || type.length > 30) throw httpError(400, 'Jenis hewan wajib diisi (maksimal 30 karakter).');
  if (!match) throw httpError(400, 'Pilih tanggal dan waktu janji yang valid.');

  const [, year, month, day, hour, minute] = match;
  const localVisit = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  if (Number.isNaN(localVisit.getTime())
    || localVisit.getFullYear() !== Number(year)
    || localVisit.getMonth() !== Number(month) - 1
    || localVisit.getDate() !== Number(day)
    || localVisit.getHours() !== Number(hour)
    || localVisit.getMinutes() !== Number(minute)
    || localVisit <= new Date()) {
    throw httpError(400, 'Tanggal dan waktu janji harus valid dan berada di masa depan.');
  }

  const dayOfWeek = dayNames[localVisit.getDay()];
  const time = `${hour}:${minute}:00`;
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [schedules] = await connection.execute(
      `SELECT schedule_id FROM vet_schedules
       WHERE clinic_id = ? AND vet_id = ? AND day_of_week = ?
         AND open_time <= ? AND close_time > ?
       LIMIT 1`,
      [clinic, vet, dayOfWeek, time, time]
    );
    if (!schedules.length) throw httpError(400, 'Dokter tidak memiliki jadwal di klinik ini pada waktu yang dipilih.');

    const [existingUsers] = await connection.execute(
      `SELECT user_id FROM users WHERE phone_number = ? AND role = 'PET_OWNER' ORDER BY user_id LIMIT 1`,
      [phone]
    );
    let userId;
    if (existingUsers.length) {
      userId = existingUsers[0].user_id;
      await connection.execute('UPDATE users SET full_name = ? WHERE user_id = ?', [name, userId]);
    } else {
      const [userResult] = await connection.execute(
        `INSERT INTO users (full_name, phone_number, role) VALUES (?, ?, 'PET_OWNER')`,
        [name, phone]
      );
      userId = userResult.insertId;
    }
    const mysqlDate = `${year}-${month}-${day} ${hour}:${minute}:00`;
    const [appointmentResult] = await connection.execute(
      `INSERT INTO appointments (user_id, vet_id, clinic_id, pet_name, pet_type, visit_date, status)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`,
      [userId, vet, clinic, pet, type, mysqlDate]
    );
    await connection.commit();
    res.status(201).json({
      message: 'Permintaan janji diterima. Klinik akan menghubungi Anda untuk konfirmasi.',
      appointment: {
        appointmentId: appointmentResult.insertId,
        status: 'PENDING',
        visitDate: `${year}-${month}-${day}T${hour}:${minute}`
      }
    });
  } catch (error) {
    if (connection) await connection.rollback();
    throw error;
  } finally {
    if (connection) connection.release();
  }
}));

app.use((req, res, next) => {
  next(httpError(404, 'Endpoint API tidak ditemukan.'));
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(error.status) || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({
    error: status >= 500 ? 'Terjadi kesalahan server.' : error.message
  });
});

async function start() {
  try {
    await pool.query('SELECT 1');
    app.listen(port, () => {
      console.log(`Vet Finder API listening at http://localhost:${port}`);
    });
  } catch (error) {
    console.error('Unable to connect to MySQL. Check backend/.env and import database/vet_finder.sql.', error.message);
    process.exitCode = 1;
  }
}

if (require.main === module) start();

module.exports = app;
