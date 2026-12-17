// Master shot list for the vertical (9:16) reel. Pure data: imported by the renderer and exported to JSON for the audio engine.
export const FPS = 30;

const S = [];
const add = (type, dur, params = {}, trans = 0.6) => S.push({ type, dur, params, trans });

// ---------------- OPENING ----------------
add('opening', 3.4, {}, 0);

// ---------------- PROLOGUE · JUNE 2025 ----------------
add('globe', 4.2, { from: 'BOM', to: 'MAN', date: '11 JUNE 2025', chapter: 'PROLOGUE', chapterTitle: 'Mumbai · Manchester', style: 'high', sun: 'day' });
add('airport', 4.3, { env: 'MAN', action: 'landing', tod: 'golden', cam: 'threshold', arrival: 'MAN' });

// ---------------- CHAPTER 1 · MÁLAGA (May) ----------------
add('globe', 3.8, { from: 'MAN', to: 'AGP', date: '16 MAY 2026', chapter: 'CHAPTER ONE', chapterTitle: 'Málaga', style: 'high', sun: 'day' });
add('airport', 3.0, { env: 'MAN', action: 'takeoff', tod: 'day', cam: 'side', departure: 'MAN' });
add('airport', 4.3, { env: 'AGP', action: 'landing', tod: 'sunset', cam: 'threshold', arrival: 'AGP' });
add('globe', 2.4, { from: 'AGP', to: 'MAN', date: '20 MAY 2026', style: 'return', ret: true, sun: 'dusk' });

// ---------------- CHAPTER 2 · ISTANBUL (June) ----------------
add('globe', 3.7, { from: 'MAN', to: 'IST', date: '12 JUNE 2026', chapter: 'CHAPTER TWO', chapterTitle: 'Istanbul', style: 'low', sun: 'day' });
add('airport', 4.2, { env: 'IST', action: 'landing', tod: 'golden', cam: 'side', arrival: 'IST' });
add('globe', 2.4, { from: 'IST', to: 'MAN', date: '17 JUNE 2026', style: 'return', ret: true, sun: 'day' });

// ---------------- CHAPTER 3 · ISTANBUL IN AUTUMN ----------------
add('globe', 3.7, { from: 'MAN', to: 'IST', date: '29 SEPTEMBER 2026', chapter: 'CHAPTER THREE', chapterTitle: 'Istanbul · Autumn', style: 'high', sun: 'dusk' });
add('cruise', 2.8, { tod: 'sunset', cam: 'rear' });
add('airport', 4.3, { env: 'IST', action: 'landing', tod: 'night', cam: 'threshold', arrival: 'IST' });
add('globe', 2.4, { from: 'IST', to: 'MAN', date: '4 OCTOBER 2026', style: 'return', ret: true, sun: 'night' });

// ---------------- CHAPTER 4 · TIRANA ----------------
add('globe', 3.7, { from: 'MAN', to: 'TIA', date: '10 OCTOBER 2026', chapter: 'CHAPTER FOUR', chapterTitle: 'Tirana', style: 'low', sun: 'day' });
add('airport', 4.3, { env: 'TIA', action: 'landing', tod: 'afternoon', cam: 'threshold', arrival: 'TIA' });
add('globe', 2.4, { from: 'TIA', to: 'MAN', date: '14 OCTOBER 2026', style: 'return', ret: true, sun: 'dusk' });

// ---------------- CHAPTER 5 · REYKJAVÍK ----------------
add('globe', 3.7, { from: 'MAN', to: 'KEF', date: '16 OCTOBER 2026', chapter: 'CHAPTER FIVE', chapterTitle: 'Reykjavík', style: 'high', sun: 'dusk' });
add('cruise', 2.8, { tod: 'aurora', cam: 'side' });
add('airport', 4.4, { env: 'KEF', action: 'landing', tod: 'aurora', cam: 'threshold', arrival: 'KEF' });
add('globe', 2.4, { from: 'KEF', to: 'MAN', date: '18 OCTOBER 2026', style: 'return', ret: true, sun: 'night' });

// ---------------- CHAPTER 6 · GLASGOW → LONDON → MUMBAI ----------------
add('globe', 4.0, { from: 'GLA', to: 'LHR', date: '17 DECEMBER 2026', chapter: 'CHAPTER SIX', chapterTitle: 'Glasgow · Mumbai', style: 'scotland', sun: 'dusk' }, 0.8);
add('airport', 4.0, { env: 'GLA', action: 'takeoff', tod: 'highland', cam: 'crane', departure: 'GLA' });
add('airport', 4.3, { env: 'LHR', action: 'landing', tod: 'night', cam: 'threshold', arrival: 'LHR', connecting: true });
add('globe', 5.0, { from: 'LHR', to: 'BOM', date: '17 DECEMBER 2026', style: 'follow', sun: 'night', longhaul: true }, 0.8);
add('airport', 5.4, { env: 'BOM', action: 'landing', tod: 'sunrise', cam: 'threshold', arrival: 'BOM', finale: true }, 0.9);
add('mumbai', 4.2, { tod: 'sunrise' }, 1.0);
add('end', 7.2, {}, 1.2);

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
