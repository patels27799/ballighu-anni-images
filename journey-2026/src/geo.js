// Airport data and spherical geometry helpers (unit sphere, Three.js Y-up).
import * as THREE from 'three';

export const AIRPORTS = {
  BHX: { code: 'BHX', city: 'Birmingham', country: 'United Kingdom', lat: 52.4539, lon: -1.7480 },
  MAN: { code: 'MAN', city: 'Manchester', country: 'United Kingdom', lat: 53.3537, lon: -2.2750 },
  AGP: { code: 'AGP', city: 'Málaga', country: 'Spain', lat: 36.6749, lon: -4.4991 },
  IST: { code: 'IST', city: 'Istanbul', country: 'Türkiye', lat: 41.2753, lon: 28.7519 },
  TIA: { code: 'TIA', city: 'Tirana', country: 'Albania', lat: 41.4147, lon: 19.7206 },
  KEF: { code: 'KEF', city: 'Reykjavík', country: 'Iceland', lat: 63.9850, lon: -22.6056 },
  GLA: { code: 'GLA', city: 'Glasgow', country: 'Scotland', lat: 55.8642, lon: -4.4331 },
  LHR: { code: 'LHR', city: 'London Heathrow', country: 'United Kingdom', lat: 51.4700, lon: -0.4543 },
  BOM: { code: 'BOM', city: 'Mumbai', country: 'India', lat: 19.0896, lon: 72.8656 },
};

const D2R = Math.PI / 180;
export function ll2v(lat, lon, r = 1, out = new THREE.Vector3()) {
  const phi = (90 - lat) * D2R, th = (lon + 180) * D2R;
  return out.set(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
}
export function v2ll(v) {
  const n = v.clone().normalize();
  const lat = 90 - Math.acos(n.y) / D2R;
  let lon = Math.atan2(n.z, -n.x) / D2R - 180;
  if (lon < -180) lon += 360;
  return { lat, lon };
}
export function slerp(a, b, t, out = new THREE.Vector3()) {
  const om = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
  if (om < 1e-6) return out.copy(a);
  const s = Math.sin(om);
  return out.copy(a).multiplyScalar(Math.sin((1 - t) * om) / s).addScaledVector(b, Math.sin(t * om) / s);
}
export function angleBetween(a, b) { return Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1)); }
// Local tangent frame at a point on the unit sphere.
export function frameAt(p) {
  const up = p.clone().normalize();
  const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();
  const north = up.clone().cross(east).normalize();
  return { up, east, north };
}
