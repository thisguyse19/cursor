/**
 * Trip Platform v2 — localStorage-only multi-trip storage, v1 migration, autosave.
 */
(function (global) {
  'use strict';

  const PLATFORM_VERSION = '2.0.0';
  const TRIP_SCHEMA_VERSION = 2;
  const LIBRARY_KEY = 'tripleTripLibrary';
  const PREFS_KEY = 'tripleAppPrefs';
  const TRIP_KEY_PREFIX = 'tripleTrip:';
  const EXPORT_FORMAT = 'triple-trip-v2';
  const EXPORT_LIBRARY_FORMAT = 'triple-trip-library-v2';

  const DEFAULT_SECTIONS = [
    { id: 'sec-tas1', title: 'Days 1–6: South', icon: '🏔', pageId: 'tas1', order: 0 },
    { id: 'sec-tas2', title: 'Days 7–11: East & West', icon: '🌊', pageId: 'tas2', order: 1 },
    { id: 'sec-melb', title: 'Melbourne & GOR', icon: '🏙', pageId: 'melb', order: 2 },
  ];

  let _activeTrip = null;
  let _saveTimer = null;
  let _initialized = false;

  function uid(prefix) {
    return (prefix || 'id') + '-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function tripStorageKey(id) {
    return TRIP_KEY_PREFIX + id;
  }

  function getLibrary() {
    return readJSON(LIBRARY_KEY, { activeTripId: null, trips: {} });
  }

  function saveLibrary(lib) {
    writeJSON(LIBRARY_KEY, lib);
  }

  function loadTripById(id) {
    if (!id) return null;
    return readJSON(tripStorageKey(id), null);
  }

  function saveTripDocument(trip) {
    if (!trip || !trip.id) throw new Error('Invalid trip document');
    trip.updatedAt = new Date().toISOString();
    trip.schemaVersion = TRIP_SCHEMA_VERSION;
    writeJSON(tripStorageKey(trip.id), trip);
    const lib = getLibrary();
    lib.trips[trip.id] = {
      id: trip.id,
      title: trip.meta?.title || 'Untitled trip',
      slug: trip.meta?.slug || trip.id,
      startDate: trip.meta?.startDate || null,
      endDate: trip.meta?.endDate || null,
      updatedAt: trip.updatedAt,
    };
    saveLibrary(lib);
    _activeTrip = trip;
  }

  function migrateV1ToTripV2(v1) {
    const id = uid('trip');
    const sections = DEFAULT_SECTIONS.map(s => ({ ...s }));
    const days = [];
    const pushDays = (arr, sectionId, pageId) => {
      if (!Array.isArray(arr)) return;
      for (const d of arr) {
        days.push({
          ...d,
          sectionId,
          pageId,
          blocks: Array.isArray(d.blocks) ? d.blocks : [],
        });
      }
    };
    pushDays(v1.itinerary?.tas1, 'sec-tas1', 'tas1');
    pushDays(v1.itinerary?.tas2, 'sec-tas2', 'tas2');
    pushDays(v1.itinerary?.melb, 'sec-melb', 'melb');

    return {
      schemaVersion: TRIP_SCHEMA_VERSION,
      id,
      updatedAt: new Date().toISOString(),
      meta: {
        title: v1.meta?.title || 'Tasmania & Melbourne',
        slug: 'tasmania-melbourne-2026',
        badge: '✈ Dec 2026',
        subtitle: v1.meta?.subtitle || '15 days · 4 friends · 1 RAV4',
        startDate: v1.tripCountdown?.start
          ? `${v1.tripCountdown.start.year}-${String(v1.tripCountdown.start.month).padStart(2, '0')}-${String(v1.tripCountdown.start.day).padStart(2, '0')}`
          : '2026-12-07',
        endDate: v1.tripCountdown?.end
          ? `${v1.tripCountdown.end.year}-${String(v1.tripCountdown.end.month).padStart(2, '0')}-${String(v1.tripCountdown.end.day).padStart(2, '0')}`
          : '2026-12-21',
        currency: 'AUD',
        timezone: 'Australia/Hobart',
        travelers: 4,
        heroTitle: null,
        heroSub: null,
      },
      appVersion: v1.appVersion || '1.0.39',
      versions: v1.versions || [],
      sections,
      days,
      places: [],
      transportLegs: [],
      driveProfiles: [defaultDriveProfile('petrol')],
      itinerary: {
        tas1: v1.itinerary?.tas1 || [],
        tas2: v1.itinerary?.tas2 || [],
        melb: v1.itinerary?.melb || [],
      },
      stays: v1.stays || [],
      costs: v1.costs || [],
      checklist: v1.checklist || [],
      clMeta: v1.clMeta || {},
      tips: v1.tips || {},
      flights: Array.isArray(v1.flights) ? v1.flights : [],
      tripCountdown: v1.tripCountdown || null,
      uiState: {
        checklistState: readJSON('checklistState', {}),
        flightOverlay: readJSON('tripleFlightOverlay', { extras: [], hidden: [], edits: {} }),
        flightBoardCollapsed: localStorage.getItem('tripleFlightBoardCollapsed') === '1',
        clSort: localStorage.getItem('tripleClSort') || 'urgency',
        editHistory: readJSON('tripHistory', []),
        tripFreshSnapshot: readJSON('tripFreshSnapshot', null),
        tripAppVersion: localStorage.getItem('tripAppVersion'),
        tripWelcomeSeen: localStorage.getItem('tripWelcomeSeen'),
        tripLastSeenVersion: localStorage.getItem('tripLastSeenVersion'),
        tripAddToHomeDismissed: localStorage.getItem('tripAddToHomeDismissed'),
      },
    };
  }

  function defaultDriveProfile(kind) {
    const id = uid('veh');
    if (kind === 'ev') {
      return {
        id,
        name: 'EV',
        fuelType: 'ev',
        consumptionL100: null,
        fuelPricePerL: null,
        evKwhPer100km: 18,
        evPricePerKwh: 0.35,
        rangeKm: 400,
        isDefault: true,
      };
    }
    return {
      id,
      name: 'Rental car',
      fuelType: 'petrol',
      consumptionL100: 8,
      fuelPricePerL: 2.4,
      evKwhPer100km: null,
      evPricePerKwh: null,
      rangeKm: null,
      isDefault: true,
    };
  }

  function createBlankTrip(title) {
    const id = uid('trip');
    return {
      schemaVersion: TRIP_SCHEMA_VERSION,
      id,
      updatedAt: new Date().toISOString(),
      meta: {
        title: title || 'New trip',
        slug: (title || 'new-trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || id,
        badge: '✈ Trip',
        subtitle: 'Custom adventure',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
        currency: 'USD',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        travelers: 2,
      },
      appVersion: PLATFORM_VERSION,
      versions: [],
      sections: [{ id: uid('sec'), title: 'Main', icon: '🗺', pageId: 'custom1', order: 0 }],
      days: [],
      places: [],
      transportLegs: [],
      driveProfiles: [defaultDriveProfile('petrol')],
      itinerary: { tas1: [], tas2: [], melb: [], custom1: [] },
      stays: [],
      costs: [],
      checklist: [],
      clMeta: {},
      tips: { sections: [] },
      flights: [],
      tripCountdown: null,
      uiState: {
        checklistState: {},
        flightOverlay: { extras: [], hidden: [], edits: {} },
        flightBoardCollapsed: false,
        clSort: 'urgency',
        editHistory: [],
        tripFreshSnapshot: null,
        tripAppVersion: null,
      },
    };
  }

  function syncItineraryFromDays(trip) {
    trip.itinerary = trip.itinerary || { tas1: [], tas2: [], melb: [] };
    for (const sec of trip.sections || []) {
      if (!sec.pageId) continue;
      trip.itinerary[sec.pageId] = (trip.days || [])
        .filter(d => d.sectionId === sec.id || d.pageId === sec.pageId)
        .map(d => {
          const { sectionId, pageId, blocks, ...rest } = d;
          return rest;
        });
    }
  }

  function syncDaysFromItinerary(trip) {
    if (!trip.days) trip.days = [];
    for (const sec of trip.sections || []) {
      const leg = trip.itinerary?.[sec.pageId];
      if (!Array.isArray(leg)) continue;
      for (const d of leg) {
        const existing = trip.days.find(x => x.id === d.id);
        if (existing) {
          Object.assign(existing, d);
          existing.sectionId = sec.id;
          existing.pageId = sec.pageId;
        } else {
          trip.days.push({ ...d, sectionId: sec.id, pageId: sec.pageId, blocks: d.blocks || [] });
        }
      }
    }
  }

  function pullUiStateFromLocalStorage(trip) {
    trip.uiState = trip.uiState || {};
    trip.uiState.checklistState = readJSON('checklistState', trip.uiState.checklistState || {});
    trip.uiState.flightOverlay = readJSON('tripleFlightOverlay', trip.uiState.flightOverlay || { extras: [], hidden: [], edits: {} });
    trip.uiState.flightBoardCollapsed = localStorage.getItem('tripleFlightBoardCollapsed') === '1';
    trip.uiState.clSort = localStorage.getItem('tripleClSort') || trip.uiState.clSort || 'urgency';
    trip.uiState.editHistory = readJSON('tripHistory', trip.uiState.editHistory || []);
    trip.uiState.tripFreshSnapshot = readJSON('tripFreshSnapshot', trip.uiState.tripFreshSnapshot);
    trip.uiState.tripAppVersion = localStorage.getItem('tripAppVersion') || trip.uiState.tripAppVersion;
  }

  function pushUiStateToLocalStorage(trip) {
    const u = trip.uiState || {};
    writeJSON('checklistState', u.checklistState || {});
    writeJSON('tripleFlightOverlay', u.flightOverlay || { extras: [], hidden: [], edits: {} });
    localStorage.setItem('tripleFlightBoardCollapsed', u.flightBoardCollapsed ? '1' : '0');
    if (u.clSort) localStorage.setItem('tripleClSort', u.clSort);
    writeJSON('tripHistory', u.editHistory || []);
    if (u.tripFreshSnapshot != null) writeJSON('tripFreshSnapshot', u.tripFreshSnapshot);
    if (u.tripAppVersion != null) localStorage.setItem('tripAppVersion', u.tripAppVersion);
  }

  function captureGlobalsIntoTrip(trip) {
    if (typeof DAYS_TAS1 !== 'undefined') {
      trip.itinerary = trip.itinerary || {};
      trip.itinerary.tas1 = DAYS_TAS1;
      trip.itinerary.tas2 = DAYS_TAS2;
      trip.itinerary.melb = DAYS_MELB;
      if (typeof window !== 'undefined' && window.DAYS_CUSTOM) {
        for (const [k, v] of Object.entries(window.DAYS_CUSTOM)) trip.itinerary[k] = v;
      }
    }
    if (typeof STAYS !== 'undefined') trip.stays = STAYS;
    if (typeof CHECKLIST !== 'undefined') trip.checklist = CHECKLIST;
    if (typeof CL_META !== 'undefined') trip.clMeta = CL_META;
    if (typeof COSTS !== 'undefined') trip.costs = COSTS;
    if (typeof TIPS !== 'undefined') trip.tips = TIPS;
    if (typeof FLIGHTS !== 'undefined') trip.flights = FLIGHTS;
    if (typeof TRIP_COUNTDOWN_META !== 'undefined') trip.tripCountdown = TRIP_COUNTDOWN_META;
    if (typeof APP_VERSION !== 'undefined') trip.appVersion = APP_VERSION;
    if (typeof VERSIONS !== 'undefined') trip.versions = VERSIONS;
    syncDaysFromItinerary(trip);
    pullUiStateFromLocalStorage(trip);
  }

  function applyTripToGlobals(trip) {
    syncItineraryFromDays(trip);
    pushUiStateToLocalStorage(trip);

    global.APP_VERSION = trip.appVersion;
    global.VERSIONS = trip.versions;
    global.DAYS_TAS1 = trip.itinerary?.tas1 || [];
    global.DAYS_TAS2 = trip.itinerary?.tas2 || [];
    global.DAYS_MELB = trip.itinerary?.melb || [];
    global.DAYS_CUSTOM = {};
    for (const sec of trip.sections || []) {
      if (sec.pageId && !['tas1', 'tas2', 'melb'].includes(sec.pageId)) {
        global.DAYS_CUSTOM[sec.pageId] = trip.itinerary?.[sec.pageId] || [];
      }
    }
    global.STAYS = trip.stays || [];
    global.CHECKLIST = trip.checklist || [];
    global.CL_META = trip.clMeta || {};
    global.COSTS = trip.costs || [];
    global.TIPS = trip.tips || {};
    global.FLIGHTS = trip.flights || [];
    global.TRIP_COUNTDOWN_META = trip.tripCountdown;
    global.TRIP_PLATFORM_ACTIVE = trip;
  }

  function scheduleSave(delayMs) {
    if (_saveTimer) clearTimeout(_saveTimer);
    _saveTimer = setTimeout(() => {
      _saveTimer = null;
      saveActiveTripNow();
    }, delayMs == null ? 400 : delayMs);
  }

  function saveActiveTripNow() {
    if (!_activeTrip) return;
    captureGlobalsIntoTrip(_activeTrip);
    saveTripDocument(_activeTrip);
    updateStorageMeter();
  }

  function getActiveTrip() {
    return _activeTrip;
  }

  function setActiveTripId(id) {
    const trip = loadTripById(id);
    if (!trip) throw new Error('Trip not found');
    const lib = getLibrary();
    lib.activeTripId = id;
    saveLibrary(lib);
    _activeTrip = trip;
    applyTripToGlobals(trip);
    return trip;
  }

  function createTrip(title) {
    const trip = createBlankTrip(title);
    saveTripDocument(trip);
    const lib = getLibrary();
    lib.activeTripId = trip.id;
    saveLibrary(lib);
    _activeTrip = trip;
    applyTripToGlobals(trip);
    return trip;
  }

  function duplicateTrip(sourceId) {
    const src = loadTripById(sourceId);
    if (!src) throw new Error('Source trip not found');
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = uid('trip');
    copy.meta = { ...copy.meta, title: (copy.meta?.title || 'Trip') + ' (copy)' };
    copy.meta.slug = copy.meta.slug + '-copy';
    copy.updatedAt = new Date().toISOString();
    saveTripDocument(copy);
    return copy;
  }

  function deleteTrip(id) {
    const lib = getLibrary();
    if (!lib.trips[id]) return;
    delete lib.trips[id];
    localStorage.removeItem(tripStorageKey(id));
    if (lib.activeTripId === id) {
      const remaining = Object.keys(lib.trips);
      lib.activeTripId = remaining[0] || null;
    }
    saveLibrary(lib);
    if (lib.activeTripId) setActiveTripId(lib.activeTripId);
    else _activeTrip = null;
  }

  async function ensureInitialized(fetchV1Template) {
    if (_initialized && _activeTrip) return _activeTrip;
    localStorage.setItem('triplePlatformVersion', PLATFORM_VERSION);

    let lib = getLibrary();
    if (lib.activeTripId && lib.trips[lib.activeTripId]) {
      _activeTrip = loadTripById(lib.activeTripId);
      applyTripToGlobals(_activeTrip);
      _initialized = true;
      return _activeTrip;
    }

    let v1 = null;
    if (typeof fetchV1Template === 'function') {
      try {
        v1 = await fetchV1Template();
      } catch (e) {
        console.warn('[TripPlatform] template fetch failed', e);
      }
    }

    if (v1) {
      _activeTrip = migrateV1ToTripV2(v1);
    } else {
      _activeTrip = createBlankTrip('My trip');
    }
    saveTripDocument(_activeTrip);
    lib = getLibrary();
    lib.activeTripId = _activeTrip.id;
    saveLibrary(lib);
    applyTripToGlobals(_activeTrip);
    _initialized = true;
    return _activeTrip;
  }

  function importTripV2JSON(text, replaceActive) {
    const data = JSON.parse(text);
    if (data.format === EXPORT_FORMAT && data.trip) {
      const trip = data.trip;
      if (!trip.id) trip.id = uid('trip');
      saveTripDocument(trip);
      if (replaceActive !== false) setActiveTripId(trip.id);
      return trip;
    }
    if (data.schemaVersion === 2 && data.id) {
      saveTripDocument(data);
      if (replaceActive !== false) setActiveTripId(data.id);
      return data;
    }
    if (data.itinerary || data.appVersion) {
      const trip = migrateV1ToTripV2(data);
      saveTripDocument(trip);
      if (replaceActive !== false) setActiveTripId(trip.id);
      return trip;
    }
    throw new Error('Unrecognised trip file format');
  }

  function exportActiveTripJSON() {
    saveActiveTripNow();
    return {
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      trip: _activeTrip,
    };
  }

  function exportLibraryJSON() {
    saveActiveTripNow();
    const lib = getLibrary();
    const trips = {};
    for (const id of Object.keys(lib.trips)) {
      trips[id] = loadTripById(id);
    }
    return {
      format: EXPORT_LIBRARY_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      library: lib,
      trips,
    };
  }

  function estimateStorageBytes() {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(TRIP_KEY_PREFIX) || k === LIBRARY_KEY || k.startsWith('triple'))) {
        total += (localStorage.getItem(k) || '').length * 2;
      }
    }
    return total;
  }

  function updateStorageMeter() {
    const els = [
      document.getElementById('tripStorageMeter'),
      document.getElementById('tripStorageMeterModal'),
    ].filter(Boolean);
    if (!els.length) return;
    const bytes = estimateStorageBytes();
    const kb = (bytes / 1024).toFixed(1);
    const warn = bytes > 4 * 1024 * 1024;
    const text = `Storage ≈ ${kb} KB${warn ? ' — approaching browser limit' : ''}`;
    for (const el of els) {
      el.textContent = text;
      el.classList.toggle('is-warn', warn);
    }
  }

  /** Haversine distance km between two lat/lng points */
  function haversineKm(a, b) {
    const R = 6371;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLng = ((b.lng - a.lng) * Math.PI) / 180;
    const lat1 = (a.lat * Math.PI) / 180;
    const lat2 = (b.lat * Math.PI) / 180;
    const h =
      Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function getPlaceById(trip, placeId) {
    return (trip.places || []).find(p => p.id === placeId) || null;
  }

  function computeDriveEstimateKm(leg, trip) {
    if (leg.routeCache?.distanceKm != null) return leg.routeCache.distanceKm;
    const stops = (leg.stopPlaceIds || [])
      .map(id => getPlaceById(trip, id))
      .filter(Boolean);
    if (stops.length < 2) return 0;
    let km = 0;
    for (let i = 0; i < stops.length - 1; i++) {
      km += haversineKm(stops[i], stops[i + 1]);
    }
    return Math.round(km * 10) / 10;
  }

  function computeFuelCostAud(leg, trip) {
    const km = computeDriveEstimateKm(leg, trip);
    const profile =
      (trip.driveProfiles || []).find(p => p.id === leg.vehicleProfileId) ||
      (trip.driveProfiles || []).find(p => p.isDefault) ||
      defaultDriveProfile('petrol');
    if (profile.fuelType === 'ev') {
      const kwh = (km * (profile.evKwhPer100km || 18)) / 100;
      return Math.round(kwh * (profile.evPricePerKwh || 0.35) * 100) / 100;
    }
    const litres = (km * (profile.consumptionL100 || 8)) / 100;
    return Math.round(litres * (profile.fuelPricePerL || 2.4) * 100) / 100;
  }

  async function fetchOsrmRoute(stops) {
    if (!stops || stops.length < 2) throw new Error('Need at least two stops');
    const coords = stops.map(p => `${p.lng},${p.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Routing HTTP ${res.status}`);
    const data = await res.json();
    if (data.code !== 'Ok' || !data.routes?.[0]) throw new Error(data.message || 'No route');
    const r = data.routes[0];
    return {
      distanceKm: Math.round((r.distance / 1000) * 10) / 10,
      durationMin: Math.round(r.duration / 60),
      polyline: r.geometry,
    };
  }

  function dayScheduledMinutes(day) {
    const blocks = day.blocks || [];
    return blocks.reduce((sum, b) => sum + (Number(b.durationMin) || 0), 0);
  }

  function dayLoadLevel(day, wakingMinutes) {
    const total = dayScheduledMinutes(day);
    const cap = wakingMinutes || 14 * 60;
    if (total > cap) return 'overload';
    if (total > cap * 0.85) return 'heavy';
    return 'ok';
  }

  global.TripPlatform = {
    PLATFORM_VERSION,
    TRIP_SCHEMA_VERSION,
    uid,
    ensureInitialized,
    getActiveTrip,
    setActiveTripId,
    createTrip,
    duplicateTrip,
    deleteTrip,
    saveActiveTripNow,
    scheduleSave,
    applyTripToGlobals,
    captureGlobalsIntoTrip,
    importTripV2JSON,
    exportActiveTripJSON,
    exportLibraryJSON,
    getLibrary,
    loadTripById,
    saveTripDocument,
    migrateV1ToTripV2,
    createBlankTrip,
    defaultDriveProfile,
    syncItineraryFromDays,
    updateStorageMeter,
    estimateStorageBytes,
    haversineKm,
    getPlaceById,
    computeDriveEstimateKm,
    computeFuelCostAud,
    fetchOsrmRoute,
    dayScheduledMinutes,
    dayLoadLevel,
  };
})(typeof window !== 'undefined' ? window : globalThis);
