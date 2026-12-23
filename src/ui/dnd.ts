// Things dragged from a panel onto the desk.
import type { DragEvent } from 'react';
import type { El } from '../core/model.ts';

export interface Dragged { /** new elements, made when dropped */ els?: () => El[]; /** picture source, fills the frame it is dropped on */ src?: string; /** resolves to a picture source (a photo to download) */ fetch?: () => Promise<string>; asset?: string }
let now: Dragged | null = null;
export const dragged = () => now;
export const drag = (item: Dragged) => ({ draggable: true, onDragStart: (e: DragEvent) => { now = item; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/x-planche-drag', '1'); }, onDragEnd: () => { now = null; } });
