// Master shot list. Pure data: imported by the renderer and exported to JSON for the audio engine.
export const FPS = 30;

const S = [];
const add = (type, dur, params = {}, trans = 0.7) => S.push({ type, dur, params, trans });

// ---------------- OPENING ----------------
add('opening', 9.0, {}, 0);

// ---------------- CHAPTER 1 ----------------
add('globe', 6.0, { from: 'BHX', to: 'MAN', date: '11 JUNE 2026', chapter: 'CHAPTER ONE', chapterTitle: 'Birmingham · Manchester', style: 'high', sun: 'day' });
add('airport', 5.5, { env: 'MAN', action: 'landing', tod: 'golden', cam: 'threshold', arrival: 'MAN' });
add('globe', 5.0, { from: 'MAN', to: 'AGP', date: '16 MAY 2026', style: 'low', sun: 'day' });
add('airport', 4.5, { env: 'MAN', action: 'takeoff', tod: 'day', cam: 'side' });
add('cruise', 4.0, { tod: 'day', cam: 'side' });
add('airport', 6.0, { env: 'AGP', action: 'landing', tod: 'sunset', cam: 'threshold', arrival: 'AGP' });
add('globe', 4.5, { from: 'AGP', to: 'MAN', date: '20 MAY 2026', style: 'return', ret: true, sun: 'dusk' });

// ---------------- CHAPTER 2 ----------------
add('globe', 5.5, { from: 'MAN', to: 'IST', date: '12 JUNE 2026', chapter: 'CHAPTER TWO', chapterTitle: 'Istanbul', style: 'high', sun: 'day' });
add('airport', 4.5, { env: 'MAN', action: 'takeoff', tod: 'morning', cam: 'chase' });
add('cruise', 3.8, { tod: 'golden', cam: 'rear' });
add('airport', 6.0, { env: 'IST', action: 'landing', tod: 'golden', cam: 'side', arrival: 'IST' });
add('globe', 4.5, { from: 'IST', to: 'MAN', date: '17 JUNE 2026', style: 'return', ret: true, sun: 'day' });

// ---------------- CHAPTER 3 ----------------
add('globe', 5.5, { from: 'MAN', to: 'IST', date: '29 SEPTEMBER 2026', chapter: 'CHAPTER THREE', chapterTitle: 'Istanbul · Autumn', style: 'low', sun: 'dusk' });
add('airport', 4.5, { env: 'MAN', action: 'takeoff', tod: 'dusk', cam: 'front' });
add('cruise', 4.0, { tod: 'sunset', cam: 'wide' });
add('airport', 6.0, { env: 'IST', action: 'landing', tod: 'night', cam: 'threshold', arrival: 'IST' });
add('globe', 4.5, { from: 'IST', to: 'MAN', date: '4 OCTOBER 2026', style: 'return', ret: true, sun: 'night' });

// ---------------- CHAPTER 4 ----------------
add('globe', 5.5, { from: 'MAN', to: 'TIA', date: '10 OCTOBER 2026', chapter: 'CHAPTER FOUR', chapterTitle: 'Tirana', style: 'high', sun: 'day' });
add('airport', 4.5, { env: 'MAN', action: 'takeoff', tod: 'day', cam: 'aerial' });
add('cruise', 3.8, { tod: 'day', cam: 'top' });
add('airport', 6.0, { env: 'TIA', action: 'landing', tod: 'afternoon', cam: 'threshold', arrival: 'TIA' });
add('globe', 4.5, { from: 'TIA', to: 'MAN', date: '14 OCTOBER 2026', style: 'return', ret: true, sun: 'dusk' });

// ---------------- CHAPTER 5 ----------------
add('globe', 5.5, { from: 'MAN', to: 'KEF', date: '16 OCTOBER 2026', chapter: 'CHAPTER FIVE', chapterTitle: 'Reykjavík', style: 'low', sun: 'dusk' });
add('airport', 4.5, { env: 'MAN', action: 'takeoff', tod: 'night', cam: 'side' });
add('cruise', 4.0, { tod: 'aurora', cam: 'side' });
add('airport', 6.5, { env: 'KEF', action: 'landing', tod: 'aurora', cam: 'threshold', arrival: 'KEF' });
add('globe', 4.5, { from: 'KEF', to: 'MAN', date: '18 OCTOBER 2026', style: 'return', ret: true, sun: 'night' });

// ---------------- CHAPTER 6 : FINALE ----------------
add('globe', 6.5, { from: 'GLA', to: 'LHR', date: '17 DECEMBER 2026', chapter: 'CHAPTER SIX', chapterTitle: 'The Final Journey', style: 'scotland', sun: 'dusk' }, 1.0);
add('airport', 7.0, { env: 'GLA', action: 'takeoff', tod: 'highland', cam: 'crane', departure: 'GLA' });
add('airport', 6.0, { env: 'LHR', action: 'landing', tod: 'night', cam: 'threshold', arrival: 'LHR', connecting: true });
add('globe', 10.0, { from: 'LHR', to: 'BOM', date: '17 DECEMBER 2026', style: 'follow', sun: 'night', longhaul: true }, 1.0);
add('cruise', 6.0, { tod: 'nightToDawn', cam: 'rear' }, 1.0);
add('airport', 7.5, { env: 'BOM', action: 'landing', tod: 'sunrise', cam: 'threshold', arrival: 'BOM', finale: true }, 1.0);
add('mumbai', 8.0, { tod: 'sunrise' }, 1.2);
add('end', 10.0, {}, 1.5);

// Resolve absolute start times (transitions overlap shots).
let t = 0;
S.forEach((s, i) => {
  if (i === 0) s.trans = 0;
  s.start = Math.max(0, t - s.trans);
  s.end = s.start + s.dur;
  s.index = i;
  t = s.end;
});
export const SHOTS = S;
export const DURATION = t;
export const TOTAL_FRAMES = Math.round(DURATION * FPS);
