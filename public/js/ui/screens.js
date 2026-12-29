import * as menu from './screens/menu.js';
import * as cars from './screens/cars.js';
import * as race from './screens/race.js';
import * as career from './screens/career.js';
import { achievements, unlock } from './screens/achievements.js';
import * as roam from './screens/roam.js';
export const SCREENS = { ...menu, ...cars, ...race, ...career, achievements, unlock, ...roam };
