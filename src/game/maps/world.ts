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

export const worldMap: MapDefinition = {
  id: 'world',
  name: 'World',
  description: 'A classic 42-territory campaign across six continents.',
  width: 1080,
  height: 660,
  continents: [
    { id: 'north-america', name: 'North America', bonus: 5, color: '#60a5fa' },
    { id: 'south-america', name: 'South America', bonus: 2, color: '#34d399' },
    { id: 'europe', name: 'Europe', bonus: 5, color: '#a78bfa' },
    { id: 'africa', name: 'Africa', bonus: 3, color: '#fbbf24' },
    { id: 'asia', name: 'Asia', bonus: 7, color: '#f87171' },
    { id: 'oceania', name: 'Oceania', bonus: 2, color: '#22d3ee' },
  ],
  territories: [
    territory('alaska', 'Alaska', 'north-america', 100, 150, [
      'northwest-territory',
      'alberta',
      'kamchatka',
    ]),
    territory('northwest-territory', 'Northwest Territory', 'north-america', 235, 112, [
      'alaska',
      'alberta',
      'ontario',
      'greenland',
    ]),
    territory('greenland', 'Greenland', 'north-america', 430, 85, [
      'northwest-territory',
      'ontario',
      'quebec',
      'iceland',
    ]),
    territory('alberta', 'Alberta', 'north-america', 190, 212, [
      'alaska',
      'northwest-territory',
      'ontario',
      'western-us',
    ]),
    territory('ontario', 'Ontario', 'north-america', 312, 198, [
      'northwest-territory',
      'alberta',
      'quebec',
      'western-us',
      'eastern-us',
      'greenland',
    ]),
    territory('quebec', 'Quebec', 'north-america', 385, 162, [
      'greenland',
      'ontario',
      'eastern-us',
    ]),
    territory('western-us', 'Western United States', 'north-america', 185, 300, [
      'alberta',
      'ontario',
      'eastern-us',
      'central-america',
    ]),
    territory('eastern-us', 'Eastern United States', 'north-america', 310, 278, [
      'ontario',
      'quebec',
      'western-us',
      'central-america',
    ]),
    territory('central-america', 'Central America', 'north-america', 235, 372, [
      'western-us',
      'eastern-us',
      'venezuela',
    ]),

    territory('venezuela', 'Venezuela', 'south-america', 345, 422, [
      'central-america',
      'peru',
      'brazil',
    ]),
    territory('peru', 'Peru', 'south-america', 305, 495, ['venezuela', 'brazil', 'argentina']),
    territory('brazil', 'Brazil', 'south-america', 440, 470, [
      'venezuela',
      'peru',
      'argentina',
      'north-africa',
    ]),
    territory('argentina', 'Argentina', 'south-america', 375, 575, ['peru', 'brazil']),

    territory('iceland', 'Iceland', 'europe', 500, 120, [
      'greenland',
      'great-britain',
      'scandinavia',
    ]),
    territory('scandinavia', 'Scandinavia', 'europe', 585, 92, [
      'iceland',
      'great-britain',
      'northern-europe',
      'ukraine',
    ]),
    territory('great-britain', 'Great Britain', 'europe', 485, 188, [
      'iceland',
      'scandinavia',
      'northern-europe',
      'western-europe',
    ]),
    territory('northern-europe', 'Northern Europe', 'europe', 565, 192, [
      'scandinavia',
      'great-britain',
      'western-europe',
      'southern-europe',
      'ukraine',
    ]),
    territory('western-europe', 'Western Europe', 'europe', 490, 265, [
      'great-britain',
      'northern-europe',
      'southern-europe',
      'north-africa',
    ]),
    territory('southern-europe', 'Southern Europe', 'europe', 555, 268, [
      'northern-europe',
      'western-europe',
      'ukraine',
      'egypt',
      'north-africa',
    ]),
    territory('ukraine', 'Ukraine', 'europe', 662, 195, [
      'scandinavia',
      'northern-europe',
      'southern-europe',
      'ural',
      'afghanistan',
      'middle-east',
    ]),

    territory('north-africa', 'North Africa', 'africa', 495, 355, [
      'western-europe',
      'southern-europe',
      'egypt',
      'east-africa',
      'congo',
      'brazil',
    ]),
    territory('egypt', 'Egypt', 'africa', 585, 350, [
      'southern-europe',
      'north-africa',
      'east-africa',
      'middle-east',
    ]),
    territory('east-africa', 'East Africa', 'africa', 625, 432, [
      'egypt',
      'north-africa',
      'congo',
      'south-africa',
      'madagascar',
      'middle-east',
    ]),
    territory('congo', 'Congo', 'africa', 550, 455, [
      'north-africa',
      'east-africa',
      'south-africa',
    ]),
    territory('south-africa', 'South Africa', 'africa', 565, 560, [
      'congo',
      'east-africa',
      'madagascar',
    ]),
    territory('madagascar', 'Madagascar', 'africa', 685, 540, ['east-africa', 'south-africa']),

    territory('ural', 'Ural', 'asia', 735, 155, ['ukraine', 'siberia', 'afghanistan', 'china']),
    territory('siberia', 'Siberia', 'asia', 810, 115, [
      'ural',
      'yakutsk',
      'irkutsk',
      'mongolia',
      'china',
    ]),
    territory('yakutsk', 'Yakutsk', 'asia', 890, 100, ['siberia', 'kamchatka', 'irkutsk']),
    territory('kamchatka', 'Kamchatka', 'asia', 965, 145, [
      'yakutsk',
      'irkutsk',
      'mongolia',
      'japan',
      'alaska',
    ]),
    territory('irkutsk', 'Irkutsk', 'asia', 840, 195, [
      'siberia',
      'yakutsk',
      'kamchatka',
      'mongolia',
    ]),
    territory('mongolia', 'Mongolia', 'asia', 815, 275, [
      'siberia',
      'irkutsk',
      'kamchatka',
      'japan',
      'china',
    ]),
    territory('japan', 'Japan', 'asia', 965, 255, ['kamchatka', 'mongolia']),
    territory('afghanistan', 'Afghanistan', 'asia', 700, 285, [
      'ukraine',
      'ural',
      'china',
      'india',
      'middle-east',
    ]),
    territory('china', 'China', 'asia', 805, 355, [
      'ural',
      'siberia',
      'mongolia',
      'afghanistan',
      'india',
      'siam',
    ]),
    territory('middle-east', 'Middle East', 'asia', 655, 365, [
      'ukraine',
      'afghanistan',
      'india',
      'egypt',
      'east-africa',
    ]),
    territory('india', 'India', 'asia', 760, 420, [
      'middle-east',
      'afghanistan',
      'china',
      'siam',
    ]),
    territory('siam', 'Siam', 'asia', 845, 440, ['india', 'china', 'indonesia']),

    territory('indonesia', 'Indonesia', 'oceania', 870, 520, [
      'siam',
      'new-guinea',
      'western-australia',
    ]),
    territory('new-guinea', 'New Guinea', 'oceania', 955, 505, [
      'indonesia',
      'western-australia',
      'eastern-australia',
    ]),
    territory('western-australia', 'Western Australia', 'oceania', 860, 590, [
      'indonesia',
      'new-guinea',
      'eastern-australia',
    ]),
    territory('eastern-australia', 'Eastern Australia', 'oceania', 965, 585, [
      'new-guinea',
      'western-australia',
    ]),
  ],
};
