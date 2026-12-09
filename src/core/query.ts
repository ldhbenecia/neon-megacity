import { CAMERA_PRESETS, type CameraPreset } from './cameraPoses';
import type { Quality, Weather } from './types';
import { isWeather } from './weather';

export * from './cameraPoses';

export interface QueryOptions {
  time?: number;
  cam?: CameraPreset;
  rain?: number;
  weather?: Weather;
  quality?: Quality;
  nogui: boolean;
}

function unit(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(1, Math.max(0, n));
}

function isPreset(value: string | null): value is CameraPreset {
  return value !== null && Object.hasOwn(CAMERA_PRESETS, value);
}

export function parseQuery(search: string): QueryOptions {
  const params = new URLSearchParams(search);
  const opts: QueryOptions = { nogui: params.has('nogui') };
  const time = unit(params.get('time'));
  if (time !== undefined) opts.time = time;
  const rain = unit(params.get('rain'));
  if (rain !== undefined) opts.rain = rain;
  const weather = params.get('weather');
  if (isWeather(weather)) opts.weather = weather;
  const cam = params.get('cam');
  if (isPreset(cam)) opts.cam = cam;
  const quality = params.get('quality');
  if (quality === 'high' || quality === 'medium' || quality === 'low' || quality === 'ci') {
    opts.quality = quality;
  }
  return opts;
}
