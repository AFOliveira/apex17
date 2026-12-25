// Luz física coerente com cada HDRI (medida: azimute/elevação nativos do sol e irradiância). Fonte única para sol, IBL, névoa e exposição.
import { Vector3, Color } from 'three';
import { SKY_PRESETS } from './config.js';

const RAD = Math.PI / 180;
const DATA = {
  // nativeAz = atan2(z, x) do sol no HDRI; elev pode ser mais alta do que a nativa (sombras menos extremas ao pôr do sol)
  tarde: { nativeAz: 34.25, elev: 47.9, sun: [1.0, 0.965, 0.88], sunIntensity: 4.4, envIntensity: 1.0, exposure: 1.05, fog: '#a9bdd6', fogDensity: 0.00016, haze: [0.52, 0.62, 0.78], scatter: [1.0, 0.9, 0.72] },
  sunset: { nativeAz: 49.8, elev: 11.5, sun: [1.0, 0.70, 0.40], sunIntensity: 4.6, envIntensity: 1.15, exposure: 1.75, fog: '#c9a98c', fogDensity: 0.00026, haze: [0.55, 0.52, 0.56], scatter: [1.0, 0.62, 0.30] },
  noite: { nativeAz: 128, elev: 63, sun: [0.92, 0.96, 1.0], sunIntensity: 3.0, envIntensity: 1.0, exposure: 1.0, fog: '#0d1322', fogDensity: 0.0015, haze: [0.035, 0.045, 0.075], scatter: [0, 0, 0] },
};

export function resolveLighting(preset = 'tarde') {
  const p = SKY_PRESETS[preset] || SKY_PRESETS.tarde, d = DATA[preset] || DATA.tarde, az = p.worldAzimuthDeg * RAD, el = d.elev * RAD;
  return {
    preset, id: p.id, hdri: p.hdri, label: p.label,
    rotY: (d.nativeAz - p.worldAzimuthDeg) * RAD, //   scene.environmentRotation.y / scene.backgroundRotation.y
    sunDir: new Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), // direção PARA o sol
    sunColor: new Color().setRGB(...d.sun), sunIntensity: d.sunIntensity, envIntensity: d.envIntensity, exposure: d.exposure,
    fogColor: new Color(d.fog), fogDensity: d.fogDensity, hazeColor: new Color().setRGB(...d.haze), scatterColor: new Color().setRGB(...d.scatter),
  };
}
