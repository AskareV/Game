// Datos del juego: rarezas, objetos y enemigos.
// Cambiar estos valores es la forma más fácil de ajustar el equilibrio del juego.
'use strict';

const RARITIES = [
  { name: 'Común',      color: '#c9c9c9', mult: 1.0,  bonuses: 0, weight: 60 },
  { name: 'Poco común', color: '#5fd35f', mult: 1.2,  bonuses: 1, weight: 25 },
  { name: 'Raro',       color: '#4f9dff', mult: 1.45, bonuses: 2, weight: 10 },
  { name: 'Épico',      color: '#b45cff', mult: 1.75, bonuses: 3, weight: 4 },
  { name: 'Legendario', color: '#ffa630', mult: 2.2,  bonuses: 4, weight: 1 },
];

const SLOTS = { arma: 'Arma', armadura: 'Armadura', casco: 'Casco', anillo: 'Anillo' };
const SLOT_ICONS = { arma: '⚔', armadura: '🛡', casco: '⛑', anillo: '💍' };

// g: género gramatical del nombre ('m' o 'f') para concordar los adjetivos.
const ITEM_BASES = {
  arma: [
    { name: 'Espada', g: 'f', atk: 4 },
    { name: 'Hacha', g: 'f', atk: 5 },
    { name: 'Daga', g: 'f', atk: 3 },
    { name: 'Maza', g: 'f', atk: 5 },
    { name: 'Lanza', g: 'f', atk: 4 },
  ],
  armadura: [
    { name: 'Túnica', g: 'f', def: 2 },
    { name: 'Cota de malla', g: 'f', def: 3 },
    { name: 'Peto', g: 'm', def: 4 },
  ],
  casco: [
    { name: 'Capucha', g: 'f', def: 1 },
    { name: 'Yelmo', g: 'm', def: 2 },
  ],
  anillo: [
    { name: 'Anillo', g: 'm' },
    { name: 'Sortija', g: 'f' },
  ],
};

// Adjetivos por rareza: [masculino, femenino].
const RARITY_ADJ = [
  null,
  [['Pulido', 'Pulida'], ['Firme', 'Firme'], ['Robusto', 'Robusta']],
  [['Rúnico', 'Rúnica'], ['Templado', 'Templada'], ['Brillante', 'Brillante']],
  [['Ancestral', 'Ancestral'], ['Arcano', 'Arcana'], ['Sombrío', 'Sombría']],
  null,
];
const LEGENDARY_SUFFIX = ['del Dragón', 'de los Reyes', 'del Alba', 'del Titán', 'de la Tormenta'];

const STAT_NAMES = { fue: 'Fuerza', def: 'Defensa', vit: 'Vitalidad', agi: 'Agilidad' };
const STAT_DESC = {
  fue: '+2 de ataque por punto',
  def: 'Reduce el daño que recibes',
  vit: '+12 de vida máxima por punto',
  agi: 'Más velocidad de ataque, críticos y movimiento',
};

// tier: nivel de zona a partir del cual aparece el enemigo.
const ENEMY_TYPES = [
  { id: 'slime',     name: 'Slime',      shape: 'slime', color: '#6ccf4f', tier: 1,  hp: 22,  atk: 4,  speed: 55,  xp: 6,  size: 12, aggro: 200 },
  { id: 'bat',       name: 'Murciélago', shape: 'bat',   color: '#8a5cc9', tier: 2,  hp: 15,  atk: 4,  speed: 115, xp: 7,  size: 10, aggro: 260 },
  { id: 'wolf',      name: 'Lobo',       shape: 'wolf',  color: '#8d8d96', tier: 3,  hp: 38,  atk: 7,  speed: 100, xp: 11, size: 13, aggro: 280 },
  { id: 'skeleton',  name: 'Esqueleto',  shape: 'skel',  color: '#e8e4d4', tier: 4,  hp: 60,  atk: 10, speed: 70,  xp: 16, size: 12, aggro: 260 },
  { id: 'orc',       name: 'Orco',       shape: 'orc',   color: '#6f8f3a', tier: 6,  hp: 100, atk: 15, speed: 68,  xp: 26, size: 15, aggro: 260 },
  { id: 'golem',     name: 'Gólem',      shape: 'golem', color: '#7d7a72', tier: 8,  hp: 200, atk: 22, speed: 45,  xp: 45, size: 18, aggro: 220 },
];
