// Built-in catalog for first open / offline / ?demo=1 — generated from Firestore by workflow/catalog-sync.mjs --seed.
// The live catalog (catalog/main) replaces it on the first successful refresh.
import type { Catalog } from '../types';
import data from './catalog.seed.json';

export const SEED = data as unknown as Catalog;
