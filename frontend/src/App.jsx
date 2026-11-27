import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, Clock3, LocateFixed, MapPin, PawPrint, Phone, Search, ShieldCheck, SlidersHorizontal, Stethoscope, X } from 'lucide-react';
import L from 'leaflet';
import { MapContainer, Marker, Polygon, Popup, TileLayer, useMap } from 'react-leaflet';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
const defaultCenter = [-6.25, 106.83];
const markerIcon = L.divIcon({
  className: 'clinic-marker-wrap',
  html: '<span class="clinic-marker"><span></span></span>',
  iconSize: [30, 38],
  iconAnchor: [15, 35]
});
const activeMarkerIcon = L.divIcon({
  className: 'clinic-marker-wrap',
  html: '<span class="clinic-marker clinic-marker-active"><span></span></span>',
  iconSize: [34, 42],
  iconAnchor: [17, 39]
});

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Permintaan gagal. Coba kembali.');
  return body;
}

function MapViewport({ clinics, selectedId }) {
  const map = useMap();
  useEffect(() => {
    const active = clinics.find((clinic) => clinic.clinicId === selectedId);
    if (active) {
      map.flyTo([active.latitude, active.longitude], Math.max(map.getZoom(), 14), { duration: 0.6 });
      return;
    }
    if (clinics.length > 1) {
      map.fitBounds(clinics.map((clinic) => [clinic.latitude, clinic.longitude]), { padding: [35, 35], maxZoom: 13 });
    } else if (clinics.length === 1) {
      map.flyTo([clinics[0].latitude, clinics[0].longitude], 13, { duration: 0.6 });
    }
  }, [clinics, map, selectedId]);
  return null;
}

function ClinicMap({ clinics, selectedId, onSelect }) {
  return (
    <div className="map-frame">
      <MapContainer center={defaultCenter} zoom={12} scrollWheelZoom={false} className="clinic-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapViewport clinics={clinics} selectedId={selectedId} />
        {clinics.map((clinic) => {
          const positions = clinic.serviceArea?.coordinates?.[0]?.map(([lng, lat]) => [lat, lng]);
          return (
            <Fragment key={clinic.clinicId}>
              {positions?.length > 2 && (
                <Polygon
                  positions={positions}
                  pathOptions={{
                    color: clinic.clinicId === selectedId ? '#2b9b91' : '#83beb6',
                    fillColor: clinic.clinicId === selectedId ? '#2b9b91' : '#9dd2ca',
                    fillOpacity: clinic.clinicId === selectedId ? 0.2 : 0.12,
                    weight: clinic.clinicId === selectedId ? 2 : 1
                  }}
                />
              )}
              <Marker
                position={[clinic.latitude, clinic.longitude]}
                icon={clinic.clinicId === selectedId ? activeMarkerIcon : markerIcon}
                eventHandlers={{ click: () => onSelect(clinic.clinicId) }}
              >
                <Popup>
                  <strong>{clinic.name}</strong>
                  <br />
                  {clinic.emergency24h ? 'Buka 24 jam' : clinic.address}
                </Popup>
              </Marker>
            </Fragment>
          );
        })}
      </MapContainer>
      <div className="map-legend"><span className="legend-dot" /> Klinik <span className="legend-area" /> Jangkauan layanan</div>
    </div>
  );
}

function BookingDialog({ clinic, vet, onClose, onBooked }) {
  const [form, setForm] = useState({
    fullName: '',
    phoneNumber: '',
    petName: '',
    petType: 'Kucing',
    visitDate: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const minDate = useMemo(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  }, []);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const result = await request('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          clinicId: clinic.clinicId,
          vetId: vet.vetId
        })
      });
      onBooked(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
        <button className="icon-button modal-close" type="button" onClick={onClose} aria-label="Tutup"><X size={20} /></button>
        <span className="eyebrow">PEMESANAN JANJI</span>
        <h2 id="booking-title">Buat jadwal pemeriksaan</h2>
        <p className="modal-doctor"><Stethoscope size={16} /> {vet.name} · {vet.specialization}</p>
        <p className="modal-clinic"><MapPin size={16} /> {clinic.name}</p>
        <form className="booking-form" onSubmit={submit}>
          <label>Nama pemilik<input name="fullName" autoComplete="name" required maxLength="100" value={form.fullName} onChange={update} placeholder="Nama lengkap" /></label>
          <label>Nomor telepon<input name="phoneNumber" autoComplete="tel" type="tel" required maxLength="15" value={form.phoneNumber} onChange={update} placeholder="08xx xxxx xxxx" /></label>
          <div className="form-row">
            <label>Nama hewan<input name="petName" required maxLength="50" value={form.petName} onChange={update} placeholder="Contoh: Mochi" /></label>
            <label>Jenis hewan<select name="petType" value={form.petType} onChange={update}><option>Kucing</option><option>Anjing</option><option>Kelinci</option><option>Burung</option><option>Hewan eksotik</option><option>Lainnya</option></select></label>
          </div>
          <label>Tanggal &amp; waktu<input name="visitDate" type="datetime-local" required min={minDate} value={form.visitDate} onChange={update} /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <p className="booking-note"><ShieldCheck size={15} /> Permintaan akan berstatus menunggu konfirmasi klinik.</p>
          <button className="button button-primary button-wide" type="submit" disabled={submitting}>{submitting ? 'Mengirim...' : 'Kirim permintaan janji'}</button>
        </form>
      </section>
    </div>
  );
}

function ClinicCard({ clinic, active, onClick }) {
  return (
    <button className={`clinic-card ${active ? 'clinic-card-active' : ''}`} onClick={onClick} type="button">
      <div className="clinic-card-top">
        <div className="clinic-avatar"><PawPrint size={20} /></div>
        <div className="clinic-title"><h3>{clinic.name}</h3><span><MapPin size={13} /> {clinic.address}</span></div>
        {clinic.emergency24h && <span className="emergency-pill"><span /> 24 jam</span>}
      </div>
      <div className="clinic-meta">
        <span><Stethoscope size={14} /> {clinic.vetCount} dokter</span>
        {clinic.distanceKm !== null && <span><LocateFixed size={14} /> {clinic.distanceKm.toFixed(1)} km</span>}
      </div>
      {!!clinic.specializations.length && (
        <div className="tag-row">{clinic.specializations.slice(0, 3).map((tag) => <span className="specialty-tag" key={tag}>{tag}</span>)}</div>
      )}
      <span className="card-arrow">Lihat detail <span>→</span></span>
    </button>
  );
}

function ClinicDetails({ clinicId, onBook }) {
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setDetails(null);
    setError('');
    request(`/clinics/${clinicId}`)
      .then((result) => active && setDetails(result))
      .catch((requestError) => active && setError(requestError.message));
    return () => { active = false; };
  }, [clinicId]);

  if (error) return <p className="inline-error">{error}</p>;
  if (!details) return <div className="detail-loading"><span className="spinner" /> Memuat jadwal klinik...</div>;
  return (
    <div className="details-panel">
      <div className="details-heading"><div><span className="eyebrow">DOKTER &amp; JADWAL</span><h2>{details.clinic.name}</h2></div></div>
      <div className="detail-contact">
        <span><MapPin size={15} /> {details.clinic.address}</span>
        {details.clinic.phone && <a href={`tel:${details.clinic.phone}`}><Phone size={15} /> {details.clinic.phone}</a>}
      </div>
      {details.vets.length ? details.vets.map((vet) => (
        <article className="vet-row" key={vet.vetId}>
          <div className="vet-avatar"><Stethoscope size={19} /></div>
          <div className="vet-info">
            <strong>{vet.name}</strong>
            <span className="vet-specialty">{vet.specialization || 'Dokter hewan umum'}</span>
            <div className="schedule-list">{vet.schedules.map((schedule) => (
              <span key={`${schedule.dayOfWeek}-${schedule.openTime}`}><Clock3 size={13} /> {schedule.dayOfWeek}, {schedule.openTime.slice(0, 5)}–{schedule.closeTime.slice(0, 5)}</span>
            ))}</div>
          </div>
          <button className="button button-small" type="button" onClick={() => onBook(details.clinic, vet)}>Buat janji</button>
        </article>
      )) : <p className="empty-note">Jadwal dokter belum tersedia untuk klinik ini.</p>}
    </div>
  );
}

export default function App() {
  const [clinics, setClinics] = useState([]);
  const [specializations, setSpecializations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedSpecialization, setSelectedSpecialization] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({ search: '', emergency24h: false, specialization: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);
  const [notice, setNotice] = useState('');
  const [locationMessage, setLocationMessage] = useState('');
  const [coordinates, setCoordinates] = useState(null);

  const loadClinics = useCallback(async (queryFilters, coordinates = null) => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (queryFilters.search) params.set('search', queryFilters.search);
    if (queryFilters.specialization) params.set('specialization', queryFilters.specialization);
    if (queryFilters.emergency24h) params.set('emergency24h', 'true');
    if (coordinates) {
      params.set('lat', coordinates.latitude);
      params.set('lng', coordinates.longitude);
      params.set('radiusKm', '50');
    }
    try {
      const result = await request(`/clinics?${params}`);
      setClinics(result.clinics);
      setSelectedId((current) => result.clinics.some((clinic) => clinic.clinicId === current)
        ? current
        : result.clinics[0]?.clinicId ?? null);
    } catch (requestError) {
      setError(requestError.message);
      setClinics([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClinics(filters, coordinates);
    request('/specializations')
      .then((result) => setSpecializations(result.specializations))
      .catch((requestError) => setError(requestError.message));
  }, [coordinates, filters, loadClinics]);

  const search = (event) => {
    event.preventDefault();
    setFilters((current) => ({ ...current, search: searchInput.trim() }));
  };
  const setEmergency = (event) => setFilters((current) => ({ ...current, emergency24h: event.target.checked }));
  const setSpecialty = (event) => {
    setSelectedSpecialization(event.target.value);
    setFilters((current) => ({ ...current, specialization: event.target.value }));
  };
  const findNearby = () => {
    setLocationMessage('');
    if (!navigator.geolocation) {
      setLocationMessage('Browser ini tidak mendukung akses lokasi.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocationMessage('Menampilkan klinik terdekat dari lokasi Anda.');
        setCoordinates({ latitude: coords.latitude, longitude: coords.longitude });
      },
      () => setLocationMessage('Lokasi tidak dapat diakses. Periksa izin lokasi browser Anda.'),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };
  const selectedClinic = clinics.find((clinic) => clinic.clinicId === selectedId);

  const appointmentBooked = (result) => {
    setBooking(null);
    setNotice(result.message);
    window.setTimeout(() => setNotice(''), 7000);
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#" aria-label="Vet Finder beranda">
          <span className="brand-mark grid place-items-center"><PawPrint size={21} /></span>
          <span>vet<span>finder</span></span>
        </a>
        <nav className="main-nav"><a className="nav-active" href="#cari">Cari klinik</a><a href="#cara-kerja">Cara kerja</a></nav>
        <a className="header-emergency" href="#cari"><CircleAlert size={16} /> Darurat? Cari 24 jam</a>
      </header>

      <main>
        <section className="hero" id="cara-kerja">
          <div className="hero-copy">
            <span className="hero-kicker"><span /> TEMAN SEHAT UNTUK SI KECIL</span>
            <h1>Perawatan terbaik,<br /><em>lebih dekat.</em></h1>
            <p>Temukan dokter hewan tepercaya di sekitar Anda. Lihat jadwal praktik dan buat janji dengan mudah.</p>
            <div className="hero-proof flex items-center"><span><ShieldCheck size={16} /> Klinik terverifikasi</span><i /><span><Clock3 size={16} /> Jadwal transparan</span></div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-sun" />
            <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
            <div className="art-paw"><PawPrint size={102} strokeWidth={1.3} /></div>
            <div className="art-sticker"><span>♥</span><small>care<br />first</small></div>
            <div className="art-label">A little care<br />goes a long way</div>
          </div>
        </section>

        <section className="finder-section" id="cari">
          <div className="section-heading">
            <div><span className="eyebrow">TEMUKAN PERAWATAN</span><h2>Klinik hewan di dekat Anda</h2></div>
            <span className="results-count">{clinics.length} klinik terdaftar</span>
          </div>
          <form className="search-panel" onSubmit={search}>
            <label className="search-field"><Search size={20} /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Cari nama klinik, dokter, atau area..." aria-label="Cari klinik, dokter, atau area" /><button className="search-submit" type="submit">Cari klinik</button></label>
            <button type="button" className="nearby-button" onClick={findNearby}><LocateFixed size={17} /> Terdekat dari saya</button>
          </form>
          <div className="filter-row">
            <span className="filter-label"><SlidersHorizontal size={15} /> Filter:</span>
            <label className="filter-toggle"><input type="checkbox" checked={filters.emergency24h} onChange={setEmergency} /><span className="toggle-track" /> Buka 24 jam</label>
            <select className="specialty-select" value={selectedSpecialization} onChange={setSpecialty} aria-label="Filter spesialisasi">
              <option value="">Semua spesialisasi</option>
              {specializations.map((specialization) => <option value={specialization} key={specialization}>{specialization}</option>)}
            </select>
            {(filters.search || filters.emergency24h || filters.specialization || coordinates) && <button className="clear-filters" type="button" onClick={() => { setSearchInput(''); setSelectedSpecialization(''); setCoordinates(null); setLocationMessage(''); setFilters({ search: '', emergency24h: false, specialization: '' }); }}>Hapus filter</button>}
          </div>
          {locationMessage && <p className="location-message">{locationMessage}</p>}

          <div className="explore-grid">
            <div className="clinic-list-column">
              <div className="list-heading"><span>{filters.emergency24h ? 'KLINIK DARURAT' : 'KLINIK PILIHAN'}</span><span>{clinics.length} hasil</span></div>
              <div className="clinic-list">
                {loading && <div className="state-card"><span className="spinner" /> Mencari klinik...</div>}
                {!loading && error && <div className="state-card error-card"><CircleAlert size={19} /><span>{error}<small>Pastikan backend dan database sudah dijalankan.</small></span></div>}
                {!loading && !error && !clinics.length && <div className="state-card empty-state"><PawPrint size={24} /><span>Belum ada klinik yang cocok.<small>Coba ubah kata kunci atau filter pencarian.</small></span></div>}
                {!loading && !error && clinics.map((clinic) => (
                  <ClinicCard key={clinic.clinicId} clinic={clinic} active={clinic.clinicId === selectedId} onClick={() => setSelectedId(clinic.clinicId)} />
                ))}
              </div>
            </div>
            <div className="map-column">
              <ClinicMap clinics={clinics} selectedId={selectedId} onSelect={setSelectedId} />
              <div className="map-caption"><span><MapPin size={15} /> Peta layanan klinik</span><small>Area berwarna menunjukkan jangkauan layanan</small></div>
            </div>
          </div>
          {selectedClinic && !loading && <ClinicDetails clinicId={selectedClinic.clinicId} onBook={(clinic, vet) => setBooking({ clinic, vet })} />}
          <div className="emergency-banner"><div className="emergency-icon"><CircleAlert size={23} /></div><div><strong>Butuh bantuan sekarang?</strong><span>Temukan klinik yang siap melayani si kecil, kapan pun dibutuhkan.</span></div><button type="button" onClick={() => setFilters((current) => ({ ...current, emergency24h: true }))}>Lihat klinik 24 jam <span>→</span></button></div>
        </section>
      </main>

      <footer className="site-footer"><a className="brand footer-brand" href="#"><span className="brand-mark grid place-items-center"><PawPrint size={17} /></span><span>vet<span>finder</span></span></a><span>Merawat mereka, sepenuh hati. <span className="footer-heart">♥</span></span><small>Data demo untuk keperluan prototipe.</small></footer>

      {notice && <div className="success-toast" role="status"><ShieldCheck size={18} /> {notice}<button type="button" onClick={() => setNotice('')} aria-label="Tutup notifikasi"><X size={16} /></button></div>}
      {booking && <BookingDialog clinic={booking.clinic} vet={booking.vet} onClose={() => setBooking(null)} onBooked={appointmentBooked} />}
    </div>
  );
}
