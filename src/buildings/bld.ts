import type { Rng } from '../core/random';
import type { BuildingSpec, Side, Tier } from '../city/types';
import type { GeoBuilder } from './builder';
import type { BaseSpec } from './params';
import { NullBuilder } from './lod';

export interface Targets {
  l0: GeoBuilder;
  l1: GeoBuilder;
  l2: GeoBuilder;
}

export interface Bld {
  spec: BaseSpec;
  rng: Rng;
  seed01: number;
  lit: number;
  wall: number;
  roof: number;
  windowY: number;
  inL2: boolean;
  tower: boolean;
  mega: boolean;
  shopSides: Set<Side>;
}

export type StreetTest = (x: number, z: number) => boolean;

export const ALL_SIDES: readonly Side[] = ['px', 'nx', 'pz', 'nz'];

export const tierStacks = (spec: BuildingSpec): Tier[][] =>
  spec.twin ? [spec.tiers, spec.twin] : [spec.tiers];

export const discards = (g: GeoBuilder): boolean => g instanceof NullBuilder;
