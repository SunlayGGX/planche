// Brand kits: colors, fonts and logos that stay the same from one design to the next.
import { uid } from '../core/util.ts';
import { saveSetting, setting } from './db.ts';
import type { FontPair } from '../core/restyle.ts';

export interface Brand { id: string; name: string; colors: string[]; /** families, used first in lists */ fonts: string[]; pair?: FontPair; /** asset ids */ logos: string[] }
const EMPTY: Brand[] = [{ id: 'main', name: 'My brand', colors: [], fonts: [], logos: [] }];
export const brands = () => setting<Brand[]>('brands', EMPTY);
export const brand = () => { const all = brands(), id = setting('brand', 'main'); return all.find((b) => b.id === id) ?? all[0]; };
export const patchBrand = (p: Partial<Brand>) => { const id = brand().id; return saveSetting('brands', brands().map((b) => (b.id === id ? { ...b, ...p } : b))); };
export async function addBrand(name: string) { const b: Brand = { id: uid(), name, colors: [], fonts: [], logos: [] }; await saveSetting('brands', [...brands(), b]); await saveSetting('brand', b.id); }
export async function removeBrand() { const id = brand().id, rest = brands().filter((b) => b.id !== id); await saveSetting('brands', rest.length ? rest : EMPTY); await saveSetting('brand', (rest[0] ?? EMPTY[0]).id); }
