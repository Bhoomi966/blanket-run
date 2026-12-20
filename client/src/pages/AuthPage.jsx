import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LANGUAGES } from '../i18n/translations';
import { useLanguage } from '../context/LanguageContext';
import { getRoleHomePath, useAuth } from '../context/AuthContext';

const ROLE_OPTIONS = [
  { id: 'donor', icon: '🎁', key: 'donor', descKey: 'donorDesc' },
  { id: 'shelter', icon: '🏠', key: 'shelter', descKey: 'shelterDesc' },
  { id: 'volunteer', icon: '🛵', key: 'volunteer', descKey: 'volunteerDesc' },
  { id: 'hub', icon: '📦', key: 'hub', descKey: 'hubDesc' },
];

export default function AuthPage() {
  const navigate = useNavigate();
  const { lang, setLang, t } = useLanguage();
  const { login, signup } = useAuth();

  const [mode, setMode] = useState('login');
  const [role, setRole] = useState('volunteer');
  const [showPassword, setShowPassword] = useState(false);
  const [isNewShelter, setIsNewShelter] = useState(false);
  const [isNewHub, setIsNewHub] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    shelterId: 'shelter-a',
    shelterName: '',
    shelterCapacity: '',
    shelterAddress: '',
    vehicleType: 'bike',
    vehicleNumber: '',
    hubId: 'hub-1',
    hubName: '',
    hubLocation: '',
    stationCode: '',
    donorLocation: '',
    lat: null,
    lng: null,
  });

  const [locating, setLocating] = useState(false);
  const [locationMsg, setLocationMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError('');
  }

  function validate() {
    if (!form.email.trim() || !form.password) return t.errRequired;
    if (mode === 'signup') {
      if (!form.fullName.trim() || !form.phone.trim()) return t.errRequired;
      if (form.password.length < 6) return t.errPasswordShort;
      if (form.password !== form.confirmPassword) return t.errPasswordMatch;
      if (role === 'shelter') {
        if (isNewShelter && !form.shelterName.trim()) return t.errRequired;
        if (!form.shelterAddress.trim()) return t.errShelterLocation;
      }
      if (role === 'hub') {
        if (isNewHub && !form.hubName.trim()) return t.errRequired;
        if (!form.hubLocation.trim()) return t.errHubLocation;
        if (!form.stationCode.trim()) return t.errStationCode;
      }
      if (role === 'donor' && !form.donorLocation.trim()) {
        return t.errDonorLocation;
      }
    }
    return '';
  }

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      setError(t.locationError);
      return;
    }
    setLocating(true);
    setLocationMsg('');
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setForm((prev) => ({
          ...prev,
          lat,
          lng,
          donorLocation: prev.donorLocation.trim()
            ? prev.donorLocation
            : `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        }));
        setLocationMsg(`${t.locationCaptured}: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
        setLocating(false);
      },
      () => {
        setError(t.locationError);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      let result;
      if (mode === 'login') {
        result = await login({
          email: form.email,
          password: form.password,
          role,
        });
        setSuccess(t.successLogin);
      } else {
        const payload = {
          role,
          name: form.fullName.trim(),
          email: form.email,
          phone: form.phone.trim(),
          password: form.password,
          preferredLang: lang,
        };

        if (role === 'shelter') {
          payload.shelterId = isNewShelter ? null : form.shelterId;
          payload.shelterAddress = form.shelterAddress.trim();
          if (isNewShelter) {
            payload.shelterName = form.shelterName.trim();
            payload.shelterCapacity = Number(form.shelterCapacity) || 0;
          }
        } else if (role === 'volunteer') {
          payload.vehicleType = form.vehicleType;
          payload.vehicleNumber = form.vehicleNumber.trim();
        } else if (role === 'hub') {
          const cleanLoc = form.hubLocation.trim();
          const cleanName = form.hubName.trim();
          const locSlug = cleanLoc
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          const nameSlug = cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          const derivedSlug = nameSlug || locSlug;
          payload.hubId =
            isNewHub || (cleanLoc && !cleanLoc.toLowerCase().includes('city hall'))
              ? derivedSlug
                ? `hub-${derivedSlug}`
                : null
              : form.hubId;
          payload.hubName = cleanName || cleanLoc;
          payload.hubLocation = cleanLoc;
          payload.stationCode = form.stationCode.trim();
        } else if (role === 'donor') {
          const cleanLoc = form.donorLocation.trim();
          const cleanName = form.fullName.trim();
          const slug = `${cleanName}-${cleanLoc}`
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          payload.hubId = slug ? `donor-${slug}` : `donor-${Date.now()}`;
          payload.hubName = cleanName;
          payload.hubLocation = cleanLoc;
          payload.sourceType = 'DONOR';
          if (Number.isFinite(form.lat) && Number.isFinite(form.lng)) {
            payload.lat = form.lat;
            payload.lng = form.lng;
          }
        }

        result = await signup(payload);
        setSuccess(t.successSignup);
      }

      if (
        result?.user?.preferredLang &&
        LANGUAGES.some((item) => item.code === result.user.preferredLang)
      ) {
        setLang(result.user.preferredLang);
      }

      setTimeout(
        () => navigate(getRoleHomePath(result.user.role), { replace: true }),
        400
      );
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? t.errNetwork : err.message);
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    'w-full rounded-xl border border-white/15 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/30';
  const optionClass = 'bg-slate-900 text-white';

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center py-4 sm:py-8">
      <div className="mb-5 flex w-full flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">{t.brand}</h1>
          <p className="text-xs text-slate-300">{t.tagline}</p>
        </div>

        <div
          className="inline-flex rounded-xl border border-white/15 bg-white/10 p-1 backdrop-blur"
          role="group"
          aria-label="Language switcher"
        >
          {LANGUAGES.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => setLang(item.code)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                lang === item.code
                  ? 'bg-sky-400 text-slate-950'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="glass-panel w-full rounded-3xl border border-white/15 p-6 shadow-2xl sm:p-8">
        <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-950/60 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setSuccess('');
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'login'
                ? 'bg-sky-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {t.login}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
              setSuccess('');
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'signup'
                ? 'bg-sky-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {t.signup}
          </button>
        </div>

        <h2 className="mb-1 text-2xl font-bold text-white">
          {mode === 'login' ? t.welcomeBack : t.createAccount}
        </h2>
        <p className="mb-5 text-sm text-slate-300">{t.selectRole}</p>

        <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {ROLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setRole(opt.id);
                setError('');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                role === opt.id
                  ? 'border-sky-400 bg-sky-400/20 text-white'
                  : 'border-white/10 bg-slate-950/40 text-slate-300 hover:border-white/30'
              }`}
            >
              <div className="mb-1 text-lg">{opt.icon}</div>
              <div className="text-xs font-bold leading-snug">{t[opt.key]}</div>
              <div className="mt-0.5 text-[11px] leading-tight text-slate-300/80">
                {t[opt.descKey]}
              </div>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-200">
                  {t.fullName} *
                </label>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(e) => updateField('fullName', e.target.value)}
                  placeholder="Rahul"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-200">
                  {t.phone} *
                </label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  placeholder="+91 98765 43210"
                  className={inputClass}
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-200">
              {t.email} *
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="name@example.com"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-200">
              {t.password} *
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                placeholder="••••••"
                className={`${inputClass} pr-16`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-sky-300 hover:text-sky-200"
              >
                {showPassword ? t.hide : t.show}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-200">
                {t.confirmPassword} *
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={form.confirmPassword}
                onChange={(e) => updateField('confirmPassword', e.target.value)}
                placeholder="••••••"
                className={inputClass}
              />
            </div>
          )}

          {mode === 'signup' && role === 'shelter' && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-sky-300">{t.shelter}</span>
                <button
                  type="button"
                  onClick={() => setIsNewShelter((v) => !v)}
                  className="text-xs text-slate-200 underline hover:text-white"
                >
                  {isNewShelter ? t.useExistingShelter : t.addNewShelter}
                </button>
              </div>
              {!isNewShelter ? (
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    {t.selectShelter}
                  </label>
                  <select
                    value={form.shelterId}
                    onChange={(e) => updateField('shelterId', e.target.value)}
                    className={inputClass}
                  >
                    <option value="shelter-a" className={optionClass}>
                      {t.shelterA}
                    </option>
                    <option value="shelter-b" className={optionClass}>
                      {t.shelterB}
                    </option>
                  </select>
                </div>
              ) : (
                <>
                  <input
                    type="text"
                    value={form.shelterName}
                    onChange={(e) => updateField('shelterName', e.target.value)}
                    placeholder={t.shelterName}
                    className={inputClass}
                  />
                  <input
                    type="number"
                    min="1"
                    value={form.shelterCapacity}
                    onChange={(e) => updateField('shelterCapacity', e.target.value)}
                    placeholder={t.shelterCapacity}
                    className={inputClass}
                  />
                </>
              )}
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  {t.shelterAddress} *
                </label>
                <input
                  type="text"
                  value={form.shelterAddress}
                  onChange={(e) => updateField('shelterAddress', e.target.value)}
                  placeholder={t.shelterAddressPlaceholder}
                  className={inputClass}
                />
              </div>
            </div>
          )}

          {mode === 'signup' && role === 'volunteer' && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/40 p-3.5">
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  {t.vehicleType}
                </label>
                <select
                  value={form.vehicleType}
                  onChange={(e) => updateField('vehicleType', e.target.value)}
                  className={inputClass}
                >
                  <option value="bike" className={optionClass}>
                    {t.bike}
                  </option>
                  <option value="car" className={optionClass}>
                    {t.car}
                  </option>
                </select>
              </div>
              <input
                type="text"
                value={form.vehicleNumber}
                onChange={(e) => updateField('vehicleNumber', e.target.value)}
                placeholder={t.vehicleNumber}
                className={inputClass}
              />
            </div>
          )}

          {mode === 'signup' && role === 'donor' && (
            <div className="space-y-3 rounded-xl border border-emerald-400/25 bg-slate-950/40 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-300">{t.donor}</span>
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={locating}
                  className="rounded-lg border border-emerald-300/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 transition hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  {locating ? t.locatingGps : t.useCurrentLocation}
                </button>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  {t.donorLocation} *
                </label>
                <input
                  type="text"
                  value={form.donorLocation}
                  onChange={(e) => updateField('donorLocation', e.target.value)}
                  placeholder={t.donorLocationPlaceholder}
                  className={inputClass}
                />
              </div>
              {locationMsg && (
                <p className="text-[11px] font-semibold text-emerald-300">
                  {locationMsg}
                </p>
              )}
            </div>
          )}

          {mode === 'signup' && role === 'hub' && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-300">{t.hub}</span>
                <button
                  type="button"
                  onClick={() => setIsNewHub((v) => !v)}
                  className="text-xs text-slate-200 underline hover:text-white"
                >
                  {isNewHub ? t.useExistingHub : t.addNewHub}
                </button>
              </div>
              {!isNewHub ? (
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    {t.selectHub}
                  </label>
                  <select
                    value={form.hubId}
                    onChange={(e) => updateField('hubId', e.target.value)}
                    className={inputClass}
                  >
                    <option value="hub-1" className={optionClass}>
                      {t.hub1}
                    </option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    {t.hubName} *
                  </label>
                  <input
                    type="text"
                    value={form.hubName}
                    onChange={(e) => updateField('hubName', e.target.value)}
                    placeholder={t.hubNamePlaceholder}
                    className={inputClass}
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  {t.hubLocation} *
                </label>
                <input
                  type="text"
                  value={form.hubLocation}
                  onChange={(e) => updateField('hubLocation', e.target.value)}
                  placeholder={t.hubLocationPlaceholder}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">
                  {t.stationCode} *
                </label>
                <input
                  type="text"
                  value={form.stationCode}
                  onChange={(e) => updateField('stationCode', e.target.value)}
                  placeholder="HUB-2026"
                  className={inputClass}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100">
              {success}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full cursor-pointer rounded-xl bg-sky-400 py-3 text-sm font-bold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
          >
            {loading
              ? t.submitting
              : mode === 'login'
              ? t.loginBtn
              : t.signupBtn}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-300">
          {mode === 'login' ? t.noAccount : t.haveAccount}{' '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setError('');
              setSuccess('');
            }}
            className="font-semibold text-sky-300 hover:underline"
          >
            {mode === 'login' ? t.signup : t.login}
          </button>
        </p>
      </div>
    </div>
  );
}