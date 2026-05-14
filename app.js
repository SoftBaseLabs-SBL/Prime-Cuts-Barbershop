/* ============================================================
   PRIMECUTS — interactions
   ============================================================ */
(function(){
  'use strict';

  /* ---------- nav scroll state ---------- */
  const nav = document.querySelector('[data-nav]');
  const onScroll = () => {
    if (window.scrollY > 12) nav.classList.add('is-scrolled');
    else nav.classList.remove('is-scrolled');
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting){
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });

  document.querySelectorAll('[data-reveal]').forEach(el => io.observe(el));

  // staggered lists
  document.querySelectorAll('[data-reveal-list]').forEach(list => {
    Array.from(list.children).forEach((c, i) => c.style.setProperty('--i', i));
    io.observe(list);
  });

  /* ---------- parallax hero photo ---------- */
  const parallaxEls = document.querySelectorAll('[data-parallax]');
  if (parallaxEls.length && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    let ticking = false;
    const onP = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        parallaxEls.forEach(el => {
          const speed = parseFloat(el.dataset.parallax) || 0.1;
          const rect = el.getBoundingClientRect();
          const center = rect.top + rect.height/2 - window.innerHeight/2;
          const img = el.querySelector('img');
          if (img) img.style.transform = `translateY(${-5 + (center * -speed * 0.04)}%)`;
        });
        ticking = false;
      });
    };
    window.addEventListener('scroll', onP, { passive: true });
    onP();
  }

  /* ---------- year ---------- */
  const yr = document.getElementById('year');
  if (yr) yr.textContent = new Date().getFullYear();

  /* ---------- open booking from CTAs ---------- */
  document.querySelectorAll('[data-open-booking]').forEach(b => {
    b.addEventListener('click', () => {
      const sec = document.getElementById('book');
      sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // focus first unselected service tile
      setTimeout(() => {
        const first = document.querySelector('input[name="service"]:not(:checked)');
        if (first) first.focus({ preventScroll: true });
      }, 600);
    });
  });

  /* ============================================================
     BOOKING ENGINE
     ============================================================ */

  // Tue=2, Wed=3, Thu=4, Fri=5, Sat=6, Sun=0; Mon closed
  const HOURS = {
    0: { open: 11, close: 15 },   // Sun
    1: null,                       // Mon closed
    2: { open: 10, close: 19 },
    3: { open: 10, close: 19 },
    4: { open: 10, close: 19 },
    5: { open: 10, close: 19 },
    6: { open:  9, close: 17 },
  };
  const DAY_NAMES = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  function startOfDay(d){ const c = new Date(d); c.setHours(0,0,0,0); return c; }
  function fmtDateLabel(d){
    return `${DAY_NAMES[d.getDay()]} ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
  }
  function fmtTime12(h, m){
    const am = h < 12;
    let H = h % 12; if (H === 0) H = 12;
    return `${H}:${m===0 ? '00' : String(m).padStart(2,'0')} ${am ? 'AM' : 'PM'}`;
  }

  // deterministic 'taken' slots so it looks like a real schedule (same on re-render)
  function isTaken(date, h, m){
    const key = date.getFullYear()*10000 + (date.getMonth()+1)*100 + date.getDate() + h*7 + m*3;
    // pseudo-random based on key
    const x = Math.sin(key) * 10000;
    const r = x - Math.floor(x);
    return r < 0.32; // ~32% slots taken
  }

  /* --- render days strip (next 14 days) --- */
  const daysWrap = document.getElementById('booking-days');
  const today = startOfDay(new Date());
  for (let i = 0; i < 14; i++){
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const dow = d.getDay();
    const closed = !HOURS[dow];
    const id = `day-${i}`;

    const label = document.createElement('label');
    label.className = 'day-pill' + (closed ? ' is-closed' : '');
    label.setAttribute('for', id);
    label.dataset.iso = d.toISOString();
    label.innerHTML = `
      <input type="radio" name="bookday" id="${id}" value="${d.toISOString()}" ${closed ? 'disabled' : ''} />
      <span class="day-pill__wd">${DAY_NAMES[dow]}</span>
      <span class="day-pill__d">${d.getDate()}</span>
      <span class="day-pill__mo">${closed ? 'closed' : MONTH_NAMES[d.getMonth()].toLowerCase()}</span>
    `;
    daysWrap.appendChild(label);
  }

  /* --- render times for selected day + duration --- */
  const timesWrap = document.getElementById('booking-times');

  function selectedDuration(){
    const r = document.querySelector('input[name="service"]:checked');
    return r ? parseInt(r.dataset.duration, 10) : 45;
  }
  function selectedDate(){
    const r = document.querySelector('input[name="bookday"]:checked');
    return r ? new Date(r.value) : null;
  }

  function renderTimes(){
    const date = selectedDate();
    const duration = selectedDuration();
    if (!date){
      timesWrap.innerHTML = `<p class="booking__empty mono">— pick a day to see open chairs</p>`;
      return updateSummary();
    }
    const hours = HOURS[date.getDay()];
    if (!hours){
      timesWrap.innerHTML = `<p class="booking__empty mono">— closed that day</p>`;
      return updateSummary();
    }
    const step = 30; // slot every 30 min
    const slots = [];
    const startMin = hours.open * 60;
    const endMin = hours.close * 60 - duration; // last start that finishes by close
    for (let t = startMin; t <= endMin; t += step){
      slots.push(t);
    }
    timesWrap.innerHTML = '';
    if (!slots.length){
      timesWrap.innerHTML = `<p class="booking__empty mono">— no openings today, try another day</p>`;
      return updateSummary();
    }
    slots.forEach((t, i) => {
      const h = Math.floor(t/60), m = t%60;
      const taken = isTaken(date, h, m);
      const id = `time-${i}`;
      const label = document.createElement('label');
      label.className = 'time-pill' + (taken ? ' is-taken' : '');
      label.setAttribute('for', id);
      label.dataset.label = fmtTime12(h, m);
      label.innerHTML = `
        <input type="radio" name="booktime" id="${id}" value="${t}" ${taken ? 'disabled' : ''} />
        ${fmtTime12(h, m)}
      `;
      timesWrap.appendChild(label);
    });
    updateSummary();
  }

  /* --- summary --- */
  const sumService = document.getElementById('sum-service');
  const sumWhen = document.getElementById('sum-when');
  const sumPrice = document.getElementById('sum-price');

  function updateSummary(){
    const svc = document.querySelector('input[name="service"]:checked');
    const day = document.querySelector('input[name="bookday"]:checked');
    const time = document.querySelector('input[name="booktime"]:checked');

    sumService.textContent = svc ? svc.value : '—';
    if (day && time){
      const d = new Date(day.value);
      const t = parseInt(time.value, 10);
      sumWhen.textContent = `${fmtDateLabel(d)} · ${fmtTime12(Math.floor(t/60), t%60)}`;
    } else if (day){
      sumWhen.textContent = fmtDateLabel(new Date(day.value));
    } else {
      sumWhen.textContent = '—';
    }
    sumPrice.textContent = svc ? `$${svc.dataset.price}` : '—';
  }

  /* --- wire events --- */
  document.querySelectorAll('input[name="service"]').forEach(r => {
    r.addEventListener('change', () => { renderTimes(); });
  });
  daysWrap.addEventListener('change', (e) => {
    if (e.target.name === 'bookday') renderTimes();
  });
  timesWrap.addEventListener('change', (e) => {
    if (e.target.name === 'booktime') updateSummary();
  });

  /* --- submit --- */
  const form = document.getElementById('booking-form');
  const done = document.getElementById('booking-done');
  const doneMsg = document.getElementById('booking-done-msg');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const svc = document.querySelector('input[name="service"]:checked');
    const day = document.querySelector('input[name="bookday"]:checked');
    const time = document.querySelector('input[name="booktime"]:checked');
    const data = new FormData(form);
    const name = (data.get('name') || '').toString().trim();
    const phone = (data.get('phone') || '').toString().trim();

    if (!svc){ document.getElementById('book').scrollIntoView({behavior:'smooth'}); return; }
    if (!day){ alert('Pick a day for your appointment.'); return; }
    if (!time){ alert('Pick an available time.'); return; }
    if (!name){ alert('Add your name so we know who to expect.'); return; }
    if (!phone){ alert('Add a mobile number for the text confirmation.'); return; }

    const d = new Date(day.value);
    const t = parseInt(time.value, 10);
    doneMsg.innerHTML = `Booked <strong>${svc.value}</strong> for <strong>${name.split(' ')[0]}</strong> on <strong>${fmtDateLabel(d)} at ${fmtTime12(Math.floor(t/60), t%60)}</strong>. A confirmation text is on its way to ${phone}.`;
    form.querySelectorAll('fieldset, .booking__summary').forEach(el => el.style.display = 'none');
    done.hidden = false;
  });

  document.getElementById('booking-reset').addEventListener('click', () => {
    form.reset();
    form.querySelectorAll('fieldset, .booking__summary').forEach(el => el.style.display = '');
    done.hidden = true;
    timesWrap.innerHTML = `<p class="booking__empty mono">— pick a service and day to see open chairs</p>`;
    updateSummary();
    document.getElementById('book').scrollIntoView({ behavior: 'smooth' });
  });

  // preselect first service for nicer initial state
  const firstSvc = document.querySelector('input[name="service"]');
  if (firstSvc){ firstSvc.checked = true; renderTimes(); }
})();
