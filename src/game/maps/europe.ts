import type { MapDefinition, TerritoryDefinition } from '../types';

function territory(
  id: string,
  name: string,
  continent: string,
  x: number,
  y: number,
  neighbors: string[],
): TerritoryDefinition {
  return { id, name, continent, x, y, neighbors };
}

export const europeMap: MapDefinition = {
  id: 'europe',
  name: 'Europe',
  description: 'A tighter 27-territory theatre built around seven contested regions.',
  width: 900,
  height: 690,
  cropped: true,
  continents: [
    { id: 'british-isles', name: 'British Isles', bonus: 2, color: '#7aa7ea' },
    { id: 'iberia', name: 'Iberia', bonus: 2, color: '#f7dd62' },
    { id: 'western-europe', name: 'Western Europe', bonus: 4, color: '#ab88d6' },
    { id: 'northern-europe', name: 'Northern Europe', bonus: 3, color: '#b9ab55' },
    { id: 'central-europe', name: 'Central Europe', bonus: 4, color: '#6ccf78' },
    { id: 'southern-europe', name: 'Southern Europe', bonus: 4, color: '#f58279' },
    { id: 'eastern-europe', name: 'Eastern Europe', bonus: 6, color: '#ea94e2' },
  ],
  territories: [
    territory('ireland', 'Ireland', 'british-isles', 158, 265, ['scotland', 'england']),
    territory('scotland', 'Scotland', 'british-isles', 221, 219, ['ireland', 'england', 'norway']),
    territory('england', 'England', 'british-isles', 219, 308, [
      'ireland',
      'scotland',
      'france',
      'low-countries',
    ]),

    territory('portugal', 'Portugal', 'iberia', 75, 505, ['spain']),
    territory('spain', 'Spain', 'iberia', 129, 555, ['portugal', 'france']),

    territory('france', 'France', 'western-europe', 245, 421, [
      'spain',
      'england',
      'low-countries',
      'germany',
      'switzerland',
      'italy',
    ]),
    territory('low-countries', 'Low Countries', 'western-europe', 290, 360, [
      'england',
      'france',
      'germany',
    ]),
    territory('germany', 'Germany', 'western-europe', 369, 349, [
      'low-countries',
      'france',
      'switzerland',
      'austria',
      'czechoslovakia',
      'poland',
      'denmark',
    ]),
    territory('switzerland', 'Switzerland', 'western-europe', 325, 448, [
      'france',
      'germany',
      'austria',
      'italy',
    ]),

    territory('denmark', 'Denmark', 'northern-europe', 360, 263, [
      'germany',
      'norway',
      'sweden',
    ]),
    territory('norway', 'Norway', 'northern-europe', 368, 162, [
      'scotland',
      'denmark',
      'sweden',
      'finland',
    ]),
    territory('sweden', 'Sweden', 'northern-europe', 455, 85, [
      'norway',
      'denmark',
      'finland',
      'baltic-states',
    ]),
    territory('finland', 'Finland', 'northern-europe', 530, 136, [
      'norway',
      'sweden',
      'western-russia',
      'baltic-states',
    ]),

    territory('poland', 'Poland', 'central-europe', 474, 341, [
      'germany',
      'czechoslovakia',
      'baltic-states',
      'belarus',
      'ukraine',
    ]),
    territory('czechoslovakia', 'Czechoslovakia', 'central-europe', 432, 402, [
      'germany',
      'poland',
      'austria',
      'hungary',
      'ukraine',
    ]),
    territory('austria', 'Austria', 'central-europe', 415, 438, [
      'switzerland',
      'germany',
      'czechoslovakia',
      'hungary',
      'yugoslavia',
      'italy',
    ]),
    territory('hungary', 'Hungary', 'central-europe', 472, 452, [
      'austria',
      'czechoslovakia',
      'ukraine',
      'romania',
      'yugoslavia',
    ]),
    territory('romania', 'Romania', 'central-europe', 558, 469, [
      'hungary',
      'ukraine',
      'bulgaria',
      'yugoslavia',
    ]),

    territory('italy', 'Italy', 'southern-europe', 357, 481, [
      'france',
      'switzerland',
      'austria',
      'yugoslavia',
      'greece',
    ]),
    territory('yugoslavia', 'Yugoslavia', 'southern-europe', 466, 501, [
      'austria',
      'hungary',
      'romania',
      'bulgaria',
      'greece',
      'italy',
    ]),
    territory('greece', 'Greece', 'southern-europe', 513, 588, [
      'italy',
      'yugoslavia',
      'bulgaria',
    ]),
    territory('bulgaria', 'Bulgaria', 'southern-europe', 564, 529, [
      'yugoslavia',
      'romania',
      'greece',
    ]),

    territory('baltic-states', 'Baltic States', 'eastern-europe', 525, 260, [
      'sweden',
      'finland',
      'western-russia',
      'belarus',
      'poland',
    ]),
    territory('belarus', 'Belarus', 'eastern-europe', 576, 326, [
      'baltic-states',
      'poland',
      'ukraine',
      'western-russia',
      'moscow',
    ]),
    territory('ukraine', 'Ukraine', 'eastern-europe', 659, 386, [
      'poland',
      'belarus',
      'czechoslovakia',
      'hungary',
      'romania',
      'western-russia',
      'moscow',
    ]),
    territory('western-russia', 'Western Russia', 'eastern-europe', 784, 102, [
      'finland',
      'baltic-states',
      'belarus',
      'ukraine',
      'moscow',
    ]),
    territory('moscow', 'Moscow', 'eastern-europe', 668, 260, [
      'belarus',
      'ukraine',
      'western-russia',
    ]),
  ],
};
