/**
 * Trip Platform — planner UI (library, sections, places, drives, vehicles, timeline).
 */
(function (global) {
  'use strict';

  const TP = () => global.TripPlatform;
  const esc = s =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/"/g, '&quot;');

  function openModal(id) {
    document.getElementById(id)?.classList.add('open');
    if (typeof syncModalScrollLock === 'function') syncModalScrollLock();
  }

  function closeModal(id) {
    document.getElementById(id)?.classList.remove('open');
    if (typeof syncModalScrollLock === 'function') syncModalScrollLock();
  }

  function reloadAppFromTrip() {
    const trip = TP().getActiveTrip();
    if (!trip) return;
    TP().applyTripToGlobals(trip);
    renderDays(DAYS_TAS1, 'days-tas1');
    renderDays(DAYS_TAS2, 'days-tas2');
    renderDays(DAYS_MELB, 'days-melb');
    if (typeof DAYS_CUSTOM === 'object' && DAYS_CUSTOM) {
      for (const pageId of Object.keys(DAYS_CUSTOM)) {
        const el = document.getElementById('days-' + pageId);
        if (el) renderDays(DAYS_CUSTOM[pageId], 'days-' + pageId);
      }
    }
    renderStays();
    renderCostTable();
    renderTips();
    renderChecklist();
    loadFlightOverlay();
    renderFlights();
    renderDynamicNav();
    renderTripMetaChrome();
    renderAllPlannerPages();
  }

  function renderTripMetaChrome() {
    const trip = TP().getActiveTrip();
    if (!trip) return;
    const m = trip.meta || {};
    const titleEl = document.querySelector('.sb-title');
    const subEl = document.querySelector('.sb-sub');
    const badgeEl = document.querySelector('.trip-badge');
    const mobileTitle = document.querySelector('.mobile-header-title');
    if (titleEl) titleEl.innerHTML = esc(m.title || 'Trip').replace(/\n/g, '<br>');
    if (subEl) subEl.textContent = m.subtitle || '';
    if (badgeEl) badgeEl.textContent = m.badge || '✈ Trip';
    if (mobileTitle) mobileTitle.textContent = m.title || 'Trip';
    document.title = (m.title || 'Trip') + ' · Triple';
  }

  function renderDynamicNav() {
    const trip = TP().getActiveTrip();
    const container = document.getElementById('nav-sections-dynamic');
    if (!container || !trip) return;
    const sections = [...(trip.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
    container.innerHTML = sections
      .map(
        sec => `<button type="button" class="nav-item" data-page="${esc(sec.pageId)}" onclick="showPage('${esc(sec.pageId)}',this)">
      <div class="nav-icon">${esc(sec.icon || '🗺')}</div>${esc(sec.title)}</button>`
      )
      .join('');
    ensureSectionPages(sections);
  }

  function ensureSectionPages(sections) {
    const main = document.querySelector('main.main');
    if (!main) return;
    for (const sec of sections) {
      if (['overview', 'tas1', 'tas2', 'melb', 'stays', 'budget', 'tips', 'checklist', 'places', 'drives', 'vehicles', 'trip-settings'].includes(sec.pageId)) continue;
      let page = document.getElementById('page-' + sec.pageId);
      if (!page) {
        page = document.createElement('section');
        page.id = 'page-' + sec.pageId;
        page.className = 'page';
        page.innerHTML = `<div class="section platform-page-head"><div class="sec-header">
          <div class="sec-tag">${esc(sec.icon || '🗺')} ${esc(sec.title)}</div>
          <h2 class="sec-title">${esc(sec.title)}</h2>
        </div><div class="day-list" id="days-${esc(sec.pageId)}"></div></div>`;
        main.appendChild(page);
      }
    }
  }

  function renderAllPlannerPages() {
    renderPlacesPage();
    renderDrivesPage();
    renderVehiclesPage();
    renderTripSettingsPage();
    renderSectionEditors();
    TP().updateStorageMeter();
  }

  function renderSectionEditors() {
    const trip = TP().getActiveTrip();
    if (!trip) return;
    const el = document.getElementById('tripSectionsEditor');
    if (!el) return;
    const sections = [...(trip.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
    el.innerHTML = sections
      .map(
        (s, i) => `<div class="platform-row glass-card">
      <input class="platform-input" data-sec-id="${esc(s.id)}" data-field="icon" value="${esc(s.icon)}" style="width:3rem;text-align:center" aria-label="Icon">
      <input class="platform-input flex-1" data-sec-id="${esc(s.id)}" data-field="title" value="${esc(s.title)}" aria-label="Section title">
      <input class="platform-input" data-sec-id="${esc(s.id)}" data-field="pageId" value="${esc(s.pageId)}" style="width:6rem" aria-label="Page id" readonly title="Internal page id">
      <button type="button" class="btn btn-outline btn-sm" onclick="TripPlannerUI.moveSection('${esc(s.id)}',-1)" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button type="button" class="btn btn-outline btn-sm" onclick="TripPlannerUI.moveSection('${esc(s.id)}',1)" ${i === sections.length - 1 ? 'disabled' : ''}>↓</button>
      <button type="button" class="btn btn-danger btn-sm" onclick="TripPlannerUI.deleteSection('${esc(s.id)}')">×</button>
    </div>`
      )
      .join('');
    el.querySelectorAll('input[data-sec-id]').forEach(inp => {
      inp.addEventListener('change', () => {
        const sec = trip.sections.find(x => x.id === inp.dataset.secId);
        if (!sec) return;
        sec[inp.dataset.field] = inp.value;
        TP().scheduleSave();
        renderDynamicNav();
        renderTripMetaChrome();
      });
    });
  }

  function addSection() {
    const trip = TP().getActiveTrip();
    const pageId = 'sec' + TP().uid('p').replace('p-', '');
    trip.sections.push({
      id: TP().uid('sec'),
      title: 'New section',
      icon: '🗺',
      pageId,
      order: trip.sections.length,
    });
    trip.itinerary = trip.itinerary || {};
    trip.itinerary[pageId] = [];
    TP().scheduleSave();
    renderSectionEditors();
    renderDynamicNav();
  }

  function moveSection(secId, dir) {
    const trip = TP().getActiveTrip();
    const sections = [...trip.sections].sort((a, b) => (a.order || 0) - (b.order || 0));
    const idx = sections.findIndex(s => s.id === secId);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= sections.length) return;
    const tmp = sections[idx].order;
    sections[idx].order = sections[j].order;
    sections[j].order = tmp;
    trip.sections = sections;
    TP().scheduleSave();
    renderSectionEditors();
    renderDynamicNav();
  }

  function deleteSection(secId) {
    if (!confirm('Delete this section? Days in it remain in the trip data.')) return;
    const trip = TP().getActiveTrip();
    trip.sections = trip.sections.filter(s => s.id !== secId);
    TP().scheduleSave();
    renderSectionEditors();
    renderDynamicNav();
  }

  function addDayToSection(sectionId) {
    const trip = TP().getActiveTrip();
    const sec = trip.sections.find(s => s.id === sectionId);
    if (!sec) return;
    const num = String((trip.days || []).length + 1).padStart(2, '0');
    const day = {
      id: TP().uid('d'),
      num,
      day: 'Day',
      date: 'TBD',
      title: 'New day',
      meta: '',
      img: '',
      imgAlt: '',
      desc: '',
      timeline: [],
      activities: [],
      sectionId: sec.id,
      pageId: sec.pageId,
      blocks: [],
    };
    trip.days.push(day);
    trip.itinerary = trip.itinerary || {};
    trip.itinerary[sec.pageId] = trip.itinerary[sec.pageId] || [];
    trip.itinerary[sec.pageId].push(day);
    TP().scheduleSave();
    reloadAppFromTrip();
  }

  function renderPlacesPage() {
    const trip = TP().getActiveTrip();
    const el = document.getElementById('places-list');
    if (!el || !trip) return;
    const places = trip.places || [];
    el.innerHTML = places.length
      ? places
          .map(
            p => `<div class="platform-card glass-card">
        <div class="platform-card-hd">
          <span class="platform-cat">${esc(p.category || 'place')}</span>
          <strong>${esc(p.name)}</strong>
          <button type="button" class="del-btn" onclick="TripPlannerUI.deletePlace('${esc(p.id)}')">×</button>
        </div>
        <div class="platform-card-body">
          <div class="platform-muted">${esc(p.address || '')}</div>
          <div class="platform-muted">${p.lat != null ? `${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}` : 'No coordinates'}</div>
          ${p.notes ? `<p>${esc(p.notes)}</p>` : ''}
        </div>
      </div>`
          )
          .join('')
      : '<p class="platform-empty">No places yet. Add stops for drives and activities.</p>';
  }

  function submitPlaceForm(ev) {
    ev.preventDefault();
    const trip = TP().getActiveTrip();
    const name = document.getElementById('placeName').value.trim();
    if (!name) return;
    const lat = parseFloat(document.getElementById('placeLat').value);
    const lng = parseFloat(document.getElementById('placeLng').value);
    trip.places.push({
      id: TP().uid('pl'),
      name,
      category: document.getElementById('placeCategory').value,
      address: document.getElementById('placeAddress').value.trim(),
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      notes: document.getElementById('placeNotes').value.trim(),
    });
    TP().scheduleSave();
    ev.target.reset();
    renderPlacesPage();
  }

  function deletePlace(id) {
    const trip = TP().getActiveTrip();
    trip.places = trip.places.filter(p => p.id !== id);
    TP().scheduleSave();
    renderPlacesPage();
  }

  async function geocodePlaceQuery() {
    const q = document.getElementById('placeGeocodeQuery')?.value.trim();
    if (!q) return;
    const status = document.getElementById('placeGeocodeStatus');
    if (status) status.textContent = 'Searching…';
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const data = await res.json();
      if (!data?.[0]) throw new Error('No results');
      document.getElementById('placeName').value = data[0].name || q;
      document.getElementById('placeAddress').value = data[0].display_name || '';
      document.getElementById('placeLat').value = data[0].lat;
      document.getElementById('placeLng').value = data[0].lon;
      if (status) status.textContent = 'Found — review and Add place';
    } catch (e) {
      if (status) status.textContent = e.message || 'Geocode failed';
    }
  }

  function renderDrivesPage() {
    const trip = TP().getActiveTrip();
    const el = document.getElementById('drives-list');
    if (!el || !trip) return;
    const legs = (trip.transportLegs || []).filter(l => l.mode === 'drive');
    el.innerHTML = legs.length
      ? legs
          .map(leg => {
            const stops = (leg.stopPlaceIds || [])
              .map(id => TP().getPlaceById(trip, id))
              .filter(Boolean)
              .map(p => p.name)
              .join(' → ');
            const km = TP().computeDriveEstimateKm(leg, trip);
            const cost = TP().computeFuelCostAud(leg, trip);
            const dur = leg.routeCache?.durationMin;
            return `<div class="platform-card glass-card">
        <div class="platform-card-hd">
          <strong>${esc(leg.title || 'Drive')}</strong>
          <button type="button" class="del-btn" onclick="TripPlannerUI.deleteDrive('${esc(leg.id)}')">×</button>
        </div>
        <div class="platform-card-body">
          <div>${esc(stops || 'No stops')}</div>
          <div class="platform-stats">${km} km · ${dur != null ? dur + ' min drive' : 'duration not routed'} · ~${trip.meta?.currency || 'AUD'} ${cost} energy est.</div>
          ${leg.routeCache?.polyline ? '<div class="platform-muted">Route cached</div>' : ''}
          <div class="platform-actions">
            <button type="button" class="btn btn-outline btn-sm" onclick="TripPlannerUI.routeDrive('${esc(leg.id)}')">Route &amp; time</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="TripPlannerUI.addDriveToDay('${esc(leg.id)}')">Add to day timeline</button>
          </div>
        </div>
      </div>`;
          })
          .join('')
      : '<p class="platform-empty">No drives yet. Add places first, then create a drive leg.</p>';
  }

  function submitDriveForm(ev) {
    ev.preventDefault();
    const trip = TP().getActiveTrip();
    const stopIds = [...document.querySelectorAll('#driveStopSelect option:checked')].map(o => o.value);
    if (stopIds.length < 2) {
      alert('Pick at least two places as stops in order.');
      return;
    }
    trip.transportLegs.push({
      id: TP().uid('drv'),
      mode: 'drive',
      title: document.getElementById('driveTitle').value.trim() || 'Drive',
      stopPlaceIds: stopIds,
      vehicleProfileId: document.getElementById('driveVehicle').value || null,
      routeCache: null,
      dayId: document.getElementById('driveDay').value || null,
    });
    TP().scheduleSave();
    ev.target.reset();
    renderDrivesPage();
  }

  async function routeDrive(legId) {
    const trip = TP().getActiveTrip();
    const leg = trip.transportLegs.find(l => l.id === legId);
    if (!leg) return;
    const stops = (leg.stopPlaceIds || [])
      .map(id => TP().getPlaceById(trip, id))
      .filter(p => p && p.lat != null && p.lng != null);
    if (stops.length < 2) {
      alert('Need at least two places with coordinates.');
      return;
    }
    try {
      leg.routeCache = await TP().fetchOsrmRoute(stops);
      TP().scheduleSave();
      renderDrivesPage();
      renderDriveMapPreview(leg);
    } catch (e) {
      const km = TP().computeDriveEstimateKm(leg, trip);
      leg.routeCache = {
        distanceKm: km,
        durationMin: Math.round(km / 60 * 60),
        polyline: null,
        fallback: true,
      };
      TP().scheduleSave();
      alert('Routing API unavailable — using straight-line distance estimate.');
      renderDrivesPage();
    }
  }

  function renderDriveMapPreview(leg) {
    const host = document.getElementById('drive-map-preview');
    if (!host || typeof L === 'undefined' || !leg.routeCache?.polyline) return;
    host.innerHTML = '';
    const map = L.map(host, { scrollWheelZoom: false }).setView([0, 0], 2);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 16,
      attribution: '© Esri',
    }).addTo(map);
    const coords = leg.routeCache.polyline.coordinates.map(c => [c[1], c[0]]);
    L.polyline(coords, { color: '#0071e3', weight: 4 }).addTo(map);
    map.fitBounds(coords, { padding: [20, 20] });
    setTimeout(() => map.invalidateSize(), 100);
  }

  function deleteDrive(id) {
    const trip = TP().getActiveTrip();
    trip.transportLegs = trip.transportLegs.filter(l => l.id !== id);
    TP().scheduleSave();
    renderDrivesPage();
  }

  function addDriveToDay(legId) {
    const trip = TP().getActiveTrip();
    const leg = trip.transportLegs.find(l => l.id === legId);
    if (!leg) return;
    const dayId = leg.dayId || (trip.days[0] && trip.days[0].id);
    const day = trip.days.find(d => d.id === dayId);
    if (!day) {
      alert('Add at least one day to the trip first.');
      return;
    }
    day.blocks = day.blocks || [];
    day.blocks.push({
      id: TP().uid('blk'),
      type: 'transport',
      title: leg.title || 'Drive',
      durationMin: leg.routeCache?.durationMin || Math.round(TP().computeDriveEstimateKm(leg, trip) / 60 * 60),
      transportLegId: leg.id,
    });
    TP().scheduleSave();
    alert('Added drive block to ' + (day.title || 'day') + '. Open Trip settings → Day timelines to review.');
    renderDayTimelinesEditor();
  }

  function renderVehiclesPage() {
    const trip = TP().getActiveTrip();
    const el = document.getElementById('vehicles-list');
    if (!el || !trip) return;
    el.innerHTML = (trip.driveProfiles || [])
      .map(
        v => `<div class="platform-card glass-card">
      <div class="platform-card-hd"><strong>${esc(v.name)}</strong> <span class="platform-cat">${esc(v.fuelType)}</span></div>
      <div class="platform-card-body platform-form-grid">
        <label>Name<input class="platform-input" data-vid="${esc(v.id)}" data-f="name" value="${esc(v.name)}"></label>
        <label>Type<select class="platform-input" data-vid="${esc(v.id)}" data-f="fuelType">
          <option value="petrol" ${v.fuelType === 'petrol' ? 'selected' : ''}>Petrol</option>
          <option value="diesel" ${v.fuelType === 'diesel' ? 'selected' : ''}>Diesel</option>
          <option value="hybrid" ${v.fuelType === 'hybrid' ? 'selected' : ''}>Hybrid</option>
          <option value="ev" ${v.fuelType === 'ev' ? 'selected' : ''}>EV</option>
        </select></label>
        <label>L/100km<input type="number" step="0.1" class="platform-input" data-vid="${esc(v.id)}" data-f="consumptionL100" value="${v.consumptionL100 ?? ''}"></label>
        <label>$/L<input type="number" step="0.01" class="platform-input" data-vid="${esc(v.id)}" data-f="fuelPricePerL" value="${v.fuelPricePerL ?? ''}"></label>
        <label>kWh/100km<input type="number" step="0.1" class="platform-input" data-vid="${esc(v.id)}" data-f="evKwhPer100km" value="${v.evKwhPer100km ?? ''}"></label>
        <label>$/kWh<input type="number" step="0.01" class="platform-input" data-vid="${esc(v.id)}" data-f="evPricePerKwh" value="${v.evPricePerKwh ?? ''}"></label>
        <label>Range km<input type="number" class="platform-input" data-vid="${esc(v.id)}" data-f="rangeKm" value="${v.rangeKm ?? ''}"></label>
      </div>
      <button type="button" class="btn btn-danger btn-sm" onclick="TripPlannerUI.deleteVehicle('${esc(v.id)}')">Remove</button>
    </div>`
      )
      .join('');
    el.querySelectorAll('[data-vid]').forEach(inp => {
      inp.addEventListener('change', () => {
        const v = trip.driveProfiles.find(x => x.id === inp.dataset.vid);
        if (!v) return;
        let val = inp.value;
        if (['consumptionL100', 'fuelPricePerL', 'evKwhPer100km', 'evPricePerKwh', 'rangeKm'].includes(inp.dataset.f)) {
          val = val === '' ? null : parseFloat(val);
        }
        v[inp.dataset.f] = val;
        TP().scheduleSave();
        populateDriveFormSelects();
      });
    });
  }

  function addVehicle(kind) {
    const trip = TP().getActiveTrip();
    trip.driveProfiles.push(TP().defaultDriveProfile(kind || 'petrol'));
    TP().scheduleSave();
    renderVehiclesPage();
    populateDriveFormSelects();
  }

  function deleteVehicle(id) {
    const trip = TP().getActiveTrip();
    if ((trip.driveProfiles || []).length <= 1) {
      alert('Keep at least one vehicle profile.');
      return;
    }
    trip.driveProfiles = trip.driveProfiles.filter(v => v.id !== id);
    TP().scheduleSave();
    renderVehiclesPage();
  }

  function renderDayTimelinesEditor() {
    const trip = TP().getActiveTrip();
    const el = document.getElementById('dayTimelinesEditor');
    if (!el || !trip) return;
    el.innerHTML = (trip.days || [])
      .map(day => {
        const load = TP().dayLoadLevel(day);
        const mins = TP().dayScheduledMinutes(day);
        const blocks = (day.blocks || [])
          .map(
            b => `<div class="platform-block-row">
          <select class="platform-input" data-day="${esc(day.id)}" data-bid="${esc(b.id)}" data-f="type">
            <option value="activity" ${b.type === 'activity' ? 'selected' : ''}>Activity</option>
            <option value="transport" ${b.type === 'transport' ? 'selected' : ''}>Transport</option>
            <option value="free" ${b.type === 'free' ? 'selected' : ''}>Free time</option>
          </select>
          <input class="platform-input flex-1" data-day="${esc(day.id)}" data-bid="${esc(b.id)}" data-f="title" value="${esc(b.title)}" placeholder="Title">
          <input type="number" class="platform-input" style="width:5rem" data-day="${esc(day.id)}" data-bid="${esc(b.id)}" data-f="durationMin" value="${b.durationMin || 0}" min="0" step="15" aria-label="Minutes">
          <span class="platform-muted">min</span>
          <button type="button" class="del-btn" onclick="TripPlannerUI.deleteBlock('${esc(day.id)}','${esc(b.id)}')">×</button>
        </div>`
          )
          .join('');
        return `<div class="platform-day-block glass-card">
        <div class="platform-card-hd">
          <strong>Day ${esc(day.num)} — ${esc(day.title)}</strong>
          <span class="platform-load platform-load--${load}">${mins} min scheduled</span>
        </div>
        ${blocks || '<p class="platform-muted">No time blocks</p>'}
        <button type="button" class="btn btn-outline btn-sm" onclick="TripPlannerUI.addBlock('${esc(day.id)}')">+ Block</button>
      </div>`;
      })
      .join('');
    el.querySelectorAll('[data-day][data-bid]').forEach(inp => {
      inp.addEventListener('change', () => {
        const day = trip.days.find(d => d.id === inp.dataset.day);
        const block = day?.blocks?.find(b => b.id === inp.dataset.bid);
        if (!block) return;
        let v = inp.value;
        if (inp.dataset.f === 'durationMin') v = parseInt(v, 10) || 0;
        block[inp.dataset.f] = v;
        TP().scheduleSave();
        renderDayTimelinesEditor();
      });
    });
  }

  function addBlock(dayId) {
    const trip = TP().getActiveTrip();
    const day = trip.days.find(d => d.id === dayId);
    if (!day) return;
    day.blocks = day.blocks || [];
    day.blocks.push({ id: TP().uid('blk'), type: 'activity', title: 'Activity', durationMin: 60 });
    TP().scheduleSave();
    renderDayTimelinesEditor();
  }

  function deleteBlock(dayId, blockId) {
    const trip = TP().getActiveTrip();
    const day = trip.days.find(d => d.id === dayId);
    if (!day) return;
    day.blocks = (day.blocks || []).filter(b => b.id !== blockId);
    TP().scheduleSave();
    renderDayTimelinesEditor();
  }

  function renderTripSettingsPage() {
    const trip = TP().getActiveTrip();
    if (!trip) return;
    const m = trip.meta || {};
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val ?? '';
    };
    set('tripMetaTitle', m.title);
    set('tripMetaSubtitle', m.subtitle);
    set('tripMetaBadge', m.badge);
    set('tripMetaStart', m.startDate);
    set('tripMetaEnd', m.endDate);
    set('tripMetaCurrency', m.currency);
    set('tripMetaTravelers', m.travelers);
    renderSectionEditors();
    renderDayTimelinesEditor();
    populateDriveFormSelects();
    renderAddDaySectionSelect();
  }

  function saveTripMetaForm() {
    const trip = TP().getActiveTrip();
    const m = trip.meta;
    m.title = document.getElementById('tripMetaTitle').value.trim() || 'Trip';
    m.subtitle = document.getElementById('tripMetaSubtitle').value.trim();
    m.badge = document.getElementById('tripMetaBadge').value.trim();
    m.startDate = document.getElementById('tripMetaStart').value;
    m.endDate = document.getElementById('tripMetaEnd').value;
    m.currency = document.getElementById('tripMetaCurrency').value.trim() || 'USD';
    m.travelers = parseInt(document.getElementById('tripMetaTravelers').value, 10) || 2;
    TP().scheduleSave();
    renderTripMetaChrome();
  }

  function populateDriveFormSelects() {
    const trip = TP().getActiveTrip();
    const stopSel = document.getElementById('driveStopSelect');
    const vehSel = document.getElementById('driveVehicle');
    const daySel = document.getElementById('driveDay');
    if (stopSel) {
      stopSel.innerHTML = (trip.places || [])
        .map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join('');
    }
    if (vehSel) {
      vehSel.innerHTML = (trip.driveProfiles || [])
        .map(v => `<option value="${esc(v.id)}">${esc(v.name)} (${esc(v.fuelType)})</option>`)
        .join('');
    }
    if (daySel) {
      daySel.innerHTML =
        `<option value="">— Day —</option>` +
        (trip.days || [])
          .map(d => `<option value="${esc(d.id)}">Day ${esc(d.num)} ${esc(d.title)}</option>`)
          .join('');
    }
  }

  function renderAddDaySectionSelect() {
    const sel = document.getElementById('addDaySectionSelect');
    const trip = TP().getActiveTrip();
    if (!sel || !trip) return;
    sel.innerHTML = trip.sections
      .map(s => `<option value="${esc(s.id)}">${esc(s.title)}</option>`)
      .join('');
  }

  function renderLibraryModal() {
    const lib = TP().getLibrary();
    const list = document.getElementById('tripLibraryList');
    if (!list) return;
    const trips = Object.values(lib.trips || {}).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    list.innerHTML = trips
      .map(
        t => `<div class="platform-library-row ${lib.activeTripId === t.id ? 'is-active' : ''}">
      <div><strong>${esc(t.title)}</strong><div class="platform-muted">${esc(t.startDate || '')} → ${esc(t.endDate || '')}</div></div>
      <div class="platform-actions">
        ${lib.activeTripId === t.id ? '<span class="platform-cat">Active</span>' : `<button type="button" class="btn btn-outline btn-sm" onclick="TripPlannerUI.switchTrip('${esc(t.id)}')">Open</button>`}
        <button type="button" class="btn btn-outline btn-sm" onclick="TripPlannerUI.duplicateTrip('${esc(t.id)}')">Copy</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="TripPlannerUI.deleteTrip('${esc(t.id)}')">Delete</button>
      </div>
    </div>`
      )
      .join('');
    TP().updateStorageMeter();
  }

  function openLibraryModal() {
    renderLibraryModal();
    openModal('tripLibraryModal');
  }

  function switchTrip(id) {
    TP().setActiveTripId(id);
    closeModal('tripLibraryModal');
    reloadAppFromTrip();
  }

  function duplicateTrip(id) {
    TP().duplicateTrip(id);
    renderLibraryModal();
  }

  function deleteTrip(id) {
    if (!confirm('Delete this trip from this device?')) return;
    TP().deleteTrip(id);
    renderLibraryModal();
    if (TP().getActiveTrip()) reloadAppFromTrip();
    else location.reload();
  }

  function createNewTrip() {
    const title = prompt('Trip name', 'New trip');
    if (title == null) return;
    TP().createTrip(title);
    closeModal('tripLibraryModal');
    reloadAppFromTrip();
  }

  function exportActiveTrip() {
    TP().saveActiveTripNow();
    const blob = new Blob([JSON.stringify(TP().exportActiveTripJSON(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `triple-trip-${TP().getActiveTrip()?.meta?.slug || 'export'}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function exportAllTrips() {
    const blob = new Blob([JSON.stringify(TP().exportLibraryJSON(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'triple-all-trips.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function startTripImport() {
    document.getElementById('tripImportInput')?.click();
  }

  function handleTripImportFile(input) {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        TP().importTripV2JSON(reader.result, true);
        closeModal('tripLibraryModal');
        reloadAppFromTrip();
        alert('Trip imported.');
      } catch (e) {
        alert(e.message || 'Import failed');
      }
      input.value = '';
    };
    reader.readAsText(file);
  }

  let _plannerFormBound = false;

  function initPlannerUI() {
    renderDynamicNav();
    renderTripMetaChrome();
    renderAllPlannerPages();
    if (_plannerFormBound) return;
    _plannerFormBound = true;
    document.getElementById('placeForm')?.addEventListener('submit', submitPlaceForm);
    document.getElementById('driveForm')?.addEventListener('submit', submitDriveForm);
    document.getElementById('tripMetaForm')?.addEventListener('submit', e => {
      e.preventDefault();
      saveTripMetaForm();
    });
  }

  global.TripPlannerUI = {
    initPlannerUI,
    reloadAppFromTrip,
    renderDynamicNav,
    renderTripMetaChrome,
    renderAllPlannerPages,
    openLibraryModal,
    switchTrip,
    duplicateTrip,
    deleteTrip,
    createNewTrip,
    exportActiveTrip,
    exportAllTrips,
    startTripImport,
    handleTripImportFile,
    addSection,
    moveSection,
    deleteSection,
    addDayToSection,
    renderPlacesPage,
    deletePlace,
    geocodePlaceQuery,
    renderDrivesPage,
    routeDrive,
    deleteDrive,
    addDriveToDay,
    renderVehiclesPage,
    addVehicle,
    deleteVehicle,
    renderDayTimelinesEditor,
    addBlock,
    deleteBlock,
    saveTripMetaForm,
  };
})(typeof window !== 'undefined' ? window : globalThis);
