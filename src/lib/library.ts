// Formats, palettes, font pairs and picture grids offered in the app.
import { type Box, cols, rows } from '../core/geometry.ts';
import { PX_PER, type Unit } from '../core/model.ts';
import type { FontPair } from '../core/restyle.ts';

export interface Size { id: string; name: string; group: string; w: number; h: number; unit: Unit }
const z = (group: string, id: string, name: string, w: number, h: number, unit: Unit = 'px'): Size => ({ id, name, group, w, h, unit });
/** Sizes in their own unit; `sizePx` converts. */
export const SIZES: Size[] = [
  z('Boards', 'moodboard', 'Moodboard', 1920, 1280), z('Boards', 'moodboard-a3', 'Moodboard to print (A3)', 420, 297, 'mm'), z('Boards', 'whiteboard', 'Whiteboard', 3200, 2000), z('Boards', 'wallpaper', 'Desktop wallpaper', 2560, 1440), z('Boards', 'phone', 'Phone wallpaper', 1170, 2532),
  z('Social', 'square', 'Square post', 1080, 1080), z('Social', 'portrait', 'Portrait post', 1080, 1350), z('Social', 'story', 'Story or reel', 1080, 1920), z('Social', 'pin', 'Tall pin', 1000, 1500), z('Social', 'cover', 'Page cover', 1640, 624), z('Social', 'thumbnail', 'Video thumbnail', 1280, 720), z('Social', 'link', 'Link preview', 1200, 630),
  z('Slides and video', 'slides', 'Slides', 1920, 1080), z('Slides and video', 'slides43', 'Slides, 4:3', 1440, 1080), z('Slides and video', 'video', 'Video', 1920, 1080), z('Slides and video', 'vertical', 'Vertical video', 1080, 1920),
  z('Print', 'poster', 'Poster (A3)', 297, 420, 'mm'), z('Print', 'poster-us', 'Poster (18 × 24 in)', 18, 24, 'in'), z('Print', 'flyer', 'Flyer (A5)', 148, 210, 'mm'), z('Print', 'card', 'Business card', 3.5, 2, 'in'), z('Print', 'invitation', 'Invitation (5 × 7 in)', 5, 7, 'in'), z('Print', 'postcard', 'Postcard (A6)', 148, 105, 'mm'), z('Print', 'menu', 'Menu (A4)', 210, 297, 'mm'),
  z('Documents', 'a4', 'Document (A4)', 210, 297, 'mm'), z('Documents', 'letter', 'Document (US Letter)', 8.5, 11, 'in'), z('Documents', 'resume', 'Résumé', 210, 297, 'mm'), z('Documents', 'invoice', 'Invoice', 210, 297, 'mm'), z('Documents', 'certificate', 'Certificate', 297, 210, 'mm'), z('Documents', 'planner', 'Planner', 297, 210, 'mm'), z('Documents', 'infographic', 'Infographic', 800, 2000),
  z('Brand', 'logo', 'Logo', 800, 800), z('Brand', 'email', 'Email header', 1200, 400),
];
export const sizePx = (s: Pick<Size, 'w' | 'h' | 'unit'>) => ({ w: s.w * PX_PER[s.unit], h: s.h * PX_PER[s.unit] });
export const sizeOf = (id: string) => SIZES.find((s) => s.id === id) ?? SIZES[0];

export const PALETTES: { name: string; colors: string[] }[] = [
  ['Clay oven', '#2b2320', '#8c3f27', '#d07b4f', '#ecc9a4', '#faf3ea'], ['Low tide', '#0f2b33', '#2c6470', '#7fb0ae', '#e2d6bf', '#f8f5ee'], ['Greenhouse', '#14261c', '#2f5d43', '#7ea172', '#d5dcb8', '#f6f5ea'], ['Apricot jam', '#3b1f1b', '#c4502b', '#f0954d', '#f9d49b', '#fff7e8'],
  ['Slate and mustard', '#22282e', '#54616b', '#d9a520', '#dfe3e2', '#fbfbf8'], ['Fig', '#23131f', '#6b2f4f', '#b7657f', '#ecc7c3', '#fbf2ee'], ['Nordic post', '#17233b', '#c8372d', '#7d95ad', '#dfe6ea', '#ffffff'], ['Pistachio', '#23301f', '#6f8f4e', '#b9cf8d', '#f1e6cc', '#fffdf5'],
  ['Night market', '#111022', '#e23f66', '#ffb238', '#3bb7a7', '#f7f2ea'], ['Porcelain', '#1c2c5b', '#4a6fb3', '#a9c0df', '#e8edf3', '#fbfcfd'], ['Rust belt', '#1f1d1b', '#a4442a', '#7a7a70', '#cfc7b8', '#f3f0ea'], ['Lemon ice', '#24303a', '#2f9c95', '#a7dccf', '#fbe26b', '#fffdf0'],
  ['Heather', '#28233d', '#6a5d92', '#a89cc8', '#dfd8ea', '#f8f6fb'], ['Kiosk', '#20201e', '#ef5b3c', '#f7c948', '#7ac0c8', '#f6f1e6'], ['Cocoa milk', '#2a1c17', '#6b4636', '#b08968', '#e4d0ba', '#fbf6f0'], ['Pool side', '#0c3c5a', '#1c8fb3', '#8fd4dc', '#ffd9b8', '#fff9f1'],
  ['Concrete', '#1b1c1d', '#5d6163', '#9da1a2', '#d5d7d6', '#f7f7f5'], ['Poppy field', '#26301f', '#d93a2b', '#849a4f', '#f0dfb4', '#fdf9ee'], ['Blush', '#4a2a30', '#d98289', '#f1bdb6', '#f9e3dc', '#fffaf8'], ['Deep forest', '#0e1b16', '#1f4a3a', '#5c8d73', '#c7b98f', '#f1ecdc'],
  ['Neon rain', '#0d0f1a', '#ff3d7f', '#28e0c8', '#6b5cff', '#f4f4ff'], ['Harvest', '#352313', '#9c5a1c', '#d99c3c', '#8a8f45', '#f7eed8'], ['Ink and paper', '#111111', '#444444', '#8a8a86', '#dcdad2', '#fbfaf6'], ['Coral reef', '#15343a', '#ff6f59', '#ffb997', '#43aa8b', '#f5f3ec'],
].map(([name, ...colors]) => ({ name, colors }));

export const PAIRS: FontPair[] = ([
  ['Gallery', 'Fraunces', 600, 'DM Sans', 400], ['Newsroom', 'Playfair Display', 700, 'Source Serif 4', 400], ['Studio', 'Bricolage Grotesque', 700, 'Instrument Sans', 400], ['Boutique', 'Bodoni Moda', 500, 'Jost', 400], ['Field notes', 'Young Serif', 400, 'Work Sans', 400], ['Loudspeaker', 'Anton', 400, 'Archivo', 400],
  ['Quiet page', 'Instrument Serif', 400, 'Instrument Sans', 400], ['Orbit', 'Unbounded', 600, 'Outfit', 400], ['Type lab', 'Space Grotesk', 700, 'Space Mono', 400], ['Letter from home', 'Caveat', 700, 'Karla', 400], ['Manor', 'Cormorant Garamond', 600, 'Josefin Sans', 400], ['Playground', 'Rubik', 800, 'Nunito', 400],
  ['Cinema', 'Limelight', 400, 'Raleway', 400], ['Diner', 'Shrikhand', 400, 'Quicksand', 500], ['Essay', 'Newsreader', 600, 'Newsreader', 400], ['Swiss room', 'Inter', 800, 'Inter', 400], ['Avenue', 'Syne', 800, 'Manrope', 400], ['Ceremony', 'Great Vibes', 400, 'EB Garamond', 400],
] as [string, string, number, string, number][]).map(([name, a, aw, b, bw]) => ({ name, head: { font: a, weight: aw }, body: { font: b, weight: bw } }));

export const GRIDS: { name: string; cells: Box[] }[] = [
  ['Two columns', rows([1, [1, 1]])], ['Two rows', cols([1, [1, 1]])], ['Three columns', rows([1, [1, 1, 1]])], ['Four', rows([1, [1, 1]], [1, [1, 1]])], ['Nine', rows([1, [1, 1, 1]], [1, [1, 1, 1]], [1, [1, 1, 1]])],
  ['Big left', cols([2, [1]], [1, [1, 1]])], ['Big right', cols([1, [1, 1, 1]], [2, [1]])], ['Big top', rows([2, [1]], [1, [1, 1, 1]])], ['Big bottom', rows([1, [1, 1]], [2, [1]])], ['Bricks', rows([1, [2, 1]], [1, [1, 2]], [1, [2, 1]])],
  ['Magazine', cols([3, [2, 1]], [2, [1, 2]], [2, [1, 1, 1]])], ['Journal', cols([1, [3, 2]], [1, [2, 3]], [1, [3, 2]])], ['Collector', cols([1, [1, 1, 1]], [2, [2, 1]], [1, [1, 1, 1]])], ['Mosaic', rows([3, [2, 3, 2]], [2, [1, 1, 1, 1]], [3, [3, 2, 2]])],
].map(([name, cells]) => ({ name: name as string, cells: cells as Box[] }));
