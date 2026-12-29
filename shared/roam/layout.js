// VALMORA: hand-drawn layout. x is east, z is south (north is -z). All names and shapes are our own.
export const HALF = 2048, WATER = 0;

export const REGIONS = [
  { id: 'alps', name: 'Kestrel Alps', center: { x: -500, z: -1150 }, radius: 950 },
  { id: 'glacier', name: 'Auren Glacier', center: { x: 1200, z: -1350 }, radius: 720 },
  { id: 'lake', name: 'Lindmere', center: { x: -560, z: 60 }, radius: 620 },
  { id: 'forest', name: 'Tannwood', center: { x: -1520, z: 0 }, radius: 620 },
  { id: 'canyon', name: 'Ember Gulch', center: { x: 1380, z: -80 }, radius: 600 },
  { id: 'city', name: 'Port Calder', center: { x: 710, z: 1180 }, radius: 560 },
  { id: 'vineyard', name: 'Solana Hills', center: { x: -620, z: 960 }, radius: 560 },
  { id: 'coast', name: 'Halcyon Coast', center: { x: -1200, z: 1400 }, radius: 620 },
  { id: 'vale', name: 'Midvale', center: { x: 330, z: 330 }, radius: 560 },
];

export const LAKE = { x: -450, z: -50, rx: 420, rz: 300 };
export const CITY = { xs: [350, 530, 710, 890, 1070], zs: [900, 1040, 1180, 1320, 1450] };
export const TOWN = { xs: [-980, -860, -740], zs: [290, 370, 450] };

export const NODES = {
  southcross: [100, 760], lindgate: [-560, 520], lakeeast: [150, 60], northshore: [-450, -480], westshore: [-1050, -150], drygate: [900, 250],
  icefoot: [620, -480], tannsouth: [-1350, 500], lodge: [-1500, -350], mesaeast: [1500, 250], gulchtop: [1350, -450], pass: [-150, -1250], station: [700, -1250],
  icerim: [1400, -1400], hochalm: [-1000, -1150], solana: [-900, 1150], point: [-1500, 1250], cove: [-450, 1400], eastcliff: [1550, 900], townwest: [-1110, 370],
  serac: [1500, -1130], vineeast: [-300, 1150], vinenorth: [-650, 760], bluff: [-1100, 1380], elmcross: [480, 130], gulchmid: [1210, 20], mesamid: [1580, -40],
  elmside: [560, 620], arena: [730, 604], orchardside: [960, 520],
};
CITY.xs.forEach((x, i) => CITY.zs.forEach((z, j) => { NODES[`c${i}${j}`] = [x, z]; }));
TOWN.xs.forEach((x, i) => TOWN.zs.forEach((z, j) => { NODES[`t${i}${j}`] = [x, z]; }));

// path: node ids and [x, z] handles. A road's spline passes through every one of them.
export const ROADS = [
  { id: 'valmora-hwy', name: 'Valmora Highway', kind: 'highway', width: 18, path: ['icefoot', [400, -270], 'lakeeast', [190, 420], 'southcross', [190, 930], 'c01'] },
  { id: 'lakeland-hwy', name: 'Lakeland Highway', kind: 'highway', width: 16, path: ['lakeeast', [40, -270], [-160, -430], 'northshore', [-780, -420], 'westshore', [-1140, 110], 'townwest'] },
  { id: 'south-road', name: 'South Road', kind: 'highway', width: 14, path: ['southcross', [-230, 680], 'lindgate'] },
  { id: 'kestrel-pass', name: 'Kestrel Pass', kind: 'mountain', width: 11, path: ['northshore', [-440, -600], [-300, -700], [-130, -720], [-60, -775], [-130, -830], [-420, -850], [-510, -905], [-430, -962], [-160, -965], [-80, -1020], [-150, -1076], [-370, -1090], [-440, -1150], [-360, -1215], 'pass', [80, -1330], [300, -1220], [500, -1340], 'station'] },
  { id: 'alm-road', name: 'Alm Road', kind: 'mountain', width: 10, path: ['northshore', [-680, -640], [-840, -720], [-760, -880], [-960, -960], 'hochalm', [-840, -1340], [-560, -1400], [-360, -1330], 'pass'] },
  { id: 'glacier-road', name: 'Glacier Road', kind: 'mountain', width: 11, path: ['icefoot', [740, -600], [880, -700], [800, -810], [600, -830], [530, -930], [640, -1030], [820, -1060], [840, -1170], 'station'] },
  { id: 'ice-rim', name: 'Ice Rim Loop', kind: 'dirt', width: 13, surface: 'snow', path: ['station', [820, -1430], [1080, -1590], [1290, -1560], 'icerim', [1560, -1290], 'serac', [1290, -980], [1040, -1010], [900, -1190], 'station'] },
  { id: 'blue-line', name: 'Blue Line', kind: 'dirt', width: 11, surface: 'ice', path: ['icerim', [1230, -1330], [1150, -1200], [1290, -1130], 'serac'] },
  { id: 'rimfall', name: 'Rimfall Road', kind: 'mountain', width: 10, path: ['serac', [1640, -960], [1560, -800], [1360, -740], [1330, -600], 'gulchtop'] },
  { id: 'ember-road', name: 'Ember Gulch Road', kind: 'street', width: 12, path: ['drygate', [1070, 170], 'gulchmid', [1130, -160], [1210, -330], 'gulchtop'] },
  { id: 'mesa-track', name: 'Mesa Track', kind: 'dirt', width: 10, path: ['gulchtop', [1620, -420], [1740, -210], 'mesamid', [1690, 130], 'mesaeast', [1240, 330], 'drygate'] },
  { id: 'dusty-cut', name: 'Dusty Cut', kind: 'dirt', width: 8, path: ['gulchmid', [1400, -60], 'mesamid'] },
  { id: 'drygate-road', name: 'Drygate Road', kind: 'street', width: 12, path: ['lakeeast', 'elmcross', [700, 180], 'drygate'] },
  { id: 'orchard-road', name: 'Orchard Road', kind: 'street', width: 12, path: ['drygate', 'orchardside', [1080, 700], 'c40'] },
  { id: 'arena-way', name: 'Arena Way', kind: 'street', width: 13, path: ['elmside', [640, 610], 'arena', [840, 588], 'orchardside'] },
  { id: 'elm-lane', name: 'Elm Lane', kind: 'street', width: 10, path: ['elmcross', [450, 380], 'elmside', 'c10'] },
  { id: 'east-cliff-road', name: 'East Cliff Road', kind: 'street', width: 12, path: ['mesaeast', [1660, 520], 'eastcliff', [1430, 1110], [1250, 1180], 'c42'] },
  { id: 'lodge-track', name: 'Lodge Track', kind: 'dirt', width: 9, path: ['westshore', [-1260, -260], 'lodge', [-1700, -130], [-1640, 200], 'tannsouth'] },
  { id: 'needle-run', name: 'Needle Run', kind: 'dirt', width: 8, path: ['lodge', [-1420, -160], [-1490, 40], [-1300, 210], 'tannsouth'] },
  { id: 'tann-road', name: 'Tann Road', kind: 'street', width: 11, path: ['townwest', [-1220, 420], 'tannsouth'] },
  { id: 'high-timber', name: 'High Timber Track', kind: 'dirt', width: 8, path: ['lodge', [-1600, -620], [-1400, -820], [-1230, -1010], 'hochalm'] },
  { id: 'vine-road', name: 'Vine Road', kind: 'street', width: 10, path: ['lindgate', 'vinenorth', [-790, 940], 'solana', [-610, 1060], 'vineeast', [-60, 990], 'southcross'] },
  { id: 'press-lane', name: 'Press Lane', kind: 'dirt', width: 8, path: ['vinenorth', [-430, 850], [-420, 1010], 'vineeast'] },
  { id: 'ridge-road', name: 'Ridge Road', kind: 'street', width: 10, path: ['solana', [-1140, 1010], [-1200, 760], 'tannsouth'] },
  { id: 'halcyon-drive', name: 'Halcyon Drive', kind: 'street', width: 12, path: ['c04', [90, 1420], [-180, 1370], 'cove', [-780, 1440], 'bluff', [-1320, 1290], 'point', [-1720, 1010], [-1640, 720], 'tannsouth'] },
  { id: 'cove-lane', name: 'Cove Lane', kind: 'street', width: 9, path: ['vineeast', [-370, 1280], 'cove'] },
  { id: 'terrace-lane', name: 'Terrace Lane', kind: 'street', width: 9, path: ['solana', [-960, 1270], 'bluff'] },
  { id: 'lind-way', name: 'Lind Way', kind: 'street', width: 11, path: ['lindgate', [-640, 440], 't21'] },
  { id: 'west-gate', name: 'West Gate', kind: 'street', width: 11, path: ['t01', 'townwest'] },
  ...CITY.zs.map((z, j) => ({ id: `street-${j}`, name: ['Foundry Street', 'Exchange Street', 'Meridian Avenue', 'Lantern Street', 'Quayside'][j], kind: 'street', width: j === 2 ? 16 : 13, path: CITY.xs.map((_, i) => `c${i}${j}`) })),
  ...CITY.xs.map((x, i) => ({ id: `avenue-${i}`, name: ['West Dock Road', 'Cooper Avenue', 'Calder Boulevard', 'Signal Avenue', 'Eastgate'][i], kind: 'street', width: i === 2 ? 16 : 13, path: CITY.zs.map((_, j) => `c${i}${j}`) })),
  ...TOWN.zs.map((z, j) => ({ id: `lane-${j}`, name: ['Lakefront Walk', 'Bell Street', 'Cooperage Lane'][j], kind: 'street', width: 9, path: TOWN.xs.map((_, i) => `t${i}${j}`) })),
  ...TOWN.xs.map((x, i) => ({ id: `alley-${i}`, name: ['Mill Lane', 'Clock Lane', 'Ferry Lane'][i], kind: 'street', width: 8, path: TOWN.zs.map((_, j) => `t${i}${j}`) })),
];

export const PLACES = [
  ['garage-lindmere', 'Lindmere Garage', 'garage', -640, 440], ['garage-calder', 'Quayside Garage', 'garage', 440, 1450], ['garage-hochalm', 'Hochalm Workshop', 'garage', -1010, -1120], ['garage-station', 'Ice Station Garage', 'garage', 680, -1270], ['garage-drygate', 'Drygate Motors', 'garage', 860, 235], ['garage-solana', 'Solana Barn', 'garage', -870, 1140],
  ['view-pass', 'Kestrel Pass Summit', 'viewpoint', -150, -1250], ['view-rim', 'Serac Balcony', 'viewpoint', 1400, -1400], ['view-point', 'Halcyon Point', 'viewpoint', -1540, 1210], ['view-mesa', 'Mesa Lookout', 'viewpoint', 1740, -210], ['view-shore', 'Westshore Jetty', 'viewpoint', -1050, -150], ['view-cliff', 'East Cliff', 'viewpoint', 1550, 900],
  ['lm-clock', 'Lindmere Clock Tower', 'landmark', -860, 370], ['lm-beacon', 'The Calder Beacon', 'landmark', 710, 1180], ['lm-light', 'Point Light', 'landmark', -1500, 1250], ['lm-lodge', 'Tannwood Lodge', 'landmark', -1500, -350], ['lm-cathedral', 'Blue Cathedral', 'landmark', 1150, -1200], ['lm-arch', 'Ember Arch', 'landmark', 1130, -160], ['lm-mills', 'Solana Windmills', 'landmark', -610, 1060], ['lm-hochalm', 'Hochalm Village', 'landmark', -1000, -1150], ['lm-harbour', 'Harbour Cranes', 'landmark', 890, 1450], ['lm-elm', 'Old Elm Crossroads', 'landmark', 480, 130], ['lm-cove', 'Cove Beach', 'landmark', -450, 1400],
];

// name, x, z: snapped to the kerb of the nearest road
export const STOPS = [
  ['Central Station', 710, 1110], ['Beacon Plaza', 770, 1180], ['Fish Market', 620, 1450], ['Ferry Terminal', 960, 1450], ['Opera House', 530, 1110], ['Foundry Gates', 800, 900], ['Eastgate Arena', 1070, 1110], ['Lantern Row', 620, 1320], ['Night Market', 980, 1320], ['West Docks', 350, 1250], ['City Hospital', 440, 900], ['Exchange Tower', 890, 970], ['Grand Hotel Calder', 710, 1385], ['Rail Museum', 440, 1180], ['Signal Park', 890, 1250],
  ['Clock Square', -860, 330], ['Lakefront Pier', -800, 290], ['Bell Bakery', -920, 370], ['Old Mill', -980, 410], ['Ferry Lane Inn', -740, 410], ['Cooperage', -800, 450], ['Lindmere Station', -600, 470], ['West Gate', -1050, 370],
  ['Westshore Jetty', -1070, -100], ['Northshore Lido', -520, -478], ['Lake View Hotel', -160, -430], ['Lakeside Camp', 110, -90], ['Elm Crossroads', 420, 122], ['Midvale School', 470, 480], ['Southcross Services', 125, 690], ['Orchard Farm', 1000, 590],
  ['Drygate Diner', 830, 222], ['Gulch Trailhead', 1160, 90], ['Mesa Motel', 1420, 290], ['Ember Overlook', 1290, -400], ['Kestrel Summit Hut', -200, -1240], ['Hairpin Cafe', -300, -845], ['Hochalm Church', -970, -1080], ['Hochalm Lifts', -900, -1270], ['Ice Station', 740, -1220], ['Glacier Hotel', 770, -620], ['Serac Balcony', 1370, -1460], ['Tannwood Lodge', -1450, -330], ['Sawmill', -1640, 170], ['Forest Gate', -1290, 465], ['Solana Square', -930, 1125], ['Windmill Row', -650, 1070], ['Press House', -640, 720], ['Cove Beach', -510, 1410], ['Bluff Gardens', -1050, 1395], ['Point Light', -1460, 1260], ['Surf Shack', -1715, 1020], ['East Cliff Chapel', 1560, 860],
];

// type, id, name, x, z, extra: snapped to the nearest road
export const SITES = [
  ['speedtrap', 'st-lake', 'Lakeland Flyer', -250, -460], ['speedtrap', 'st-valmora', 'Vale Mile', 175, 300], ['speedtrap', 'st-meridian', 'Meridian Trap', 620, 1180], ['speedtrap', 'st-coast', 'Halcyon Rush', -760, 1440], ['speedtrap', 'st-gulch', 'Echo Wall', 1160, -240], ['speedtrap', 'st-ice', 'Cold Light', 1190, -1590], ['speedtrap', 'st-south', 'South Road Sprint', -230, 680], ['speedtrap', 'st-forest', 'Timberline', -1690, 60], ['speedtrap', 'st-orchard', 'Apple Shot', 1000, 590], ['speedtrap', 'st-cliff', 'Cliffhanger', 1650, 560], ['speedtrap', 'st-quay', 'Quayside Dash', 800, 1450], ['speedtrap', 'st-pass', 'Thin Air', 190, -1270],
  ['driftzone', 'dz-hairpins', 'Kestrel Hairpins', -300, -700, { length: 760 }], ['driftzone', 'dz-glacier', 'Icefoot Bends', 740, -600, { length: 620 }], ['driftzone', 'dz-blue', 'Blue Line Slide', 1300, -1360, { length: 380 }], ['driftzone', 'dz-alm', 'Alm Switchbacks', -680, -640, { length: 520 }], ['driftzone', 'dz-gulch', 'Gulch Snake', 1070, 170, { length: 480 }], ['driftzone', 'dz-needle', 'Needle Threads', -1440, -230, { length: 520 }], ['driftzone', 'dz-ridge', 'Harvest Curls', -1000, 1090, { length: 460 }], ['driftzone', 'dz-rimfall', 'Rimfall Drop', 1600, -1010, { length: 520 }], ['driftzone', 'dz-point', 'Lighthouse Sweep', -1320, 1290, { length: 560 }],
  ['jump', 'jp-mesa', 'Mesa Leap', 1670, -350], ['jump', 'jp-rim', 'Rim Launcher', 950, -1520], ['jump', 'jp-needle', 'Pine Hop', -1430, 120], ['jump', 'jp-press', 'Cork Popper', -425, 900], ['jump', 'jp-cut', 'Dusty Kicker', 1400, -60], ['jump', 'jp-timber', 'Log Flight', -1510, -715], ['jump', 'jp-lodge', 'Lodge Lift', -1700, 0], ['jump', 'jp-serac', 'Serac Skip', 1380, -1040], ['jump', 'jp-dust', 'Motel Gap', 1350, 310],
  // the two sides of the pursuit game: Road Warden posts and Magpie hide-outs, on the road edge
  ['pursuit', 'ps-calder', 'Calder Warden Post', 1070, 985, { side: 'cop' }], ['pursuit', 'ps-lindgate', 'Lindgate Warden Post', -430, 575, { side: 'cop' }], ['pursuit', 'ps-drygate', 'Drygate Warden Post', 960, 330, { side: 'cop' }],
  ['pursuit', 'ho-timber', 'The Hollow Barn', -1490, 60, { side: 'robber' }], ['pursuit', 'ho-gulch', 'Redwall Shed', 1400, 300, { side: 'robber' }], ['pursuit', 'ho-cove', 'Tar and Rope', -90, 1390, { side: 'robber' }], ['pursuit', 'ho-alm', 'Cold Hay Loft', -790, -830, { side: 'robber' }],
  ['race', 'rc-lake', 'Lindmere Lakelap', 0, 0, { format: 'circuit', via: ['lakeeast', 'northshore', 'westshore', 'townwest', 't01', 't11', 't21', 'lindgate', 'southcross'], laps: 1 }],
  ['race', 'rc-kestrel', 'Over the Kestrel', 0, 0, { format: 'sprint', via: ['northshore', 'pass', 'station'] }],
  ['race', 'rc-ice', 'Ice Rim Dash', 0, 0, { format: 'circuit', via: ['station', 'icerim', 'serac'], laps: 1 }],
  ['race', 'rc-grid', 'Calder Grid', 0, 0, { format: 'circuit', via: ['c01', 'c21', 'c23', 'c43', 'c44', 'c04'], laps: 1 }],
  ['race', 'rc-gulch', 'Gulch Runner', 0, 0, { format: 'circuit', via: ['drygate', 'gulchmid', 'gulchtop', 'mesamid', 'mesaeast'], laps: 1 }],
  ['race', 'rc-halcyon', 'Halcyon Sprint', 0, 0, { format: 'sprint', via: ['c04', 'cove', 'bluff', 'point', 'tannsouth'] }],
  ['race', 'rc-forest', 'Needle and Thread', 0, 0, { format: 'sprint', via: ['westshore', 'lodge', 'tannsouth', 'townwest'] }],
  ['race', 'rc-harvest', 'Harvest Run', 0, 0, { format: 'sprint', via: ['lindgate', 'vinenorth', 'solana', 'vineeast', 'southcross'] }],
  ['race', 'rc-rimfall', 'The Long Drop', 0, 0, { format: 'sprint', via: ['station', 'icerim', 'serac', 'gulchtop', 'gulchmid', 'drygate'] }],
  ['race', 'rc-icefoot', 'Icefoot Ascent', 0, 0, { format: 'sprint', via: ['icefoot', 'station', 'icerim'] }],
  ['race', 'rc-highalm', 'High Alm Loop', 0, 0, { format: 'circuit', via: ['northshore', 'hochalm', 'pass'], laps: 1 }],
  ['race', 'rc-seaside', 'Eastgate to Mesa', 0, 0, { format: 'sprint', via: ['c42', 'eastcliff', 'mesaeast', 'drygate', 'c40'] }],
];

// Car-football ground, agreed with roam. heading points goal to goal (here +x); the floor is dead flat at arena.y.
export const FOOTBALL = { id: 'fb-kettle', type: 'football', name: 'The Kettle', x: 730, z: 500, heading: Math.PI / 2, gate: { x: 730, z: 604, heading: Math.PI / 2 },
  halfLength: 55, halfWidth: 37, arena: { length: 110, width: 74, corner: 12, wallH: 9, goalW: 18, goalH: 7, goalDepth: 6, y: 26 } };

// Hidden cuts between two roads. Not in ROAM.roads or the graph; they sit in ROAM.secrets with a hint. First and last points join a road.
export const SECRETS = [
  { id: 'sc-stair', name: "Marmot's Stair", surface: 'dirt', width: 7, hint: 'Two lone larches mark a gap above the second hairpin.', path: [[-60, -775], [20, -850], [10, -950], [-80, -1020]] },
  { id: 'sc-tunnel', name: 'Frostgate Cut', surface: 'ice', width: 8, hint: 'The ice hums where the rim road bends north.', cave: [0.3, 0.72], path: [[1080, -1590], [1050, -1470], [1110, -1340], [1230, -1330]] },
  { id: 'sc-needle', name: 'Owl Cut', surface: 'dirt', width: 7, hint: 'Listen for owls past the westshore bend.', path: [[-1260, -260], [-1235, -120], [-1215, 60], [-1300, 210]] },
  { id: 'sc-slot', name: 'Whisper Slot', surface: 'sand', width: 7, hint: 'A dark line in the red wall, south of the middle gulch.', path: [[1210, 20], [1290, 110], [1390, 150], [1500, 250]] },
  { id: 'sc-cellar', name: 'Cellar Run', surface: 'dirt', width: 6.5, hint: 'Behind the longest vine row the ground is worn.', path: [[-790, 940], [-700, 1010], [-610, 1060]] },
  { id: 'sc-alley', name: 'Lamplighter Alley', surface: 'asphalt', width: 6.5, hint: 'One street in Port Calder has no sign.', path: [[530, 1250], [620, 1250], [710, 1250]] },
  { id: 'sc-tide', name: 'Low Tide Run', surface: 'sand', width: 9, hint: 'The beach goes further than it looks.', path: [[-450, 1400], [-330, 1450], [-180, 1370]] },
  { id: 'sc-timber', name: 'Fallen Giant', surface: 'dirt', width: 7, hint: 'A track nobody logs leaves High Timber.', path: [[-1600, -620], [-1470, -560], [-1390, -440], [-1380, -310]] },
];

// id, name, road, x, z near which to look, twist (0 jump, +-1 barrel roll), width, length, height. The exact spot is the flattest verge nearby.
export const RAMPS = [
  ['rp-vale', 'Vale Popper', 'valmora-hwy', 180, 420, 0, 6, 13, 2.0], ['rp-lake', 'Lido Twist', 'lakeland-hwy', -320, -470, 1, 6, 14, 2.1], ['rp-shore', 'Westshore Kick', 'lakeland-hwy', -1100, -20, 0, 6, 12, 1.9], ['rp-south', 'South Corkscrew', 'south-road', -230, 680, -1, 6, 14, 2.1],
  ['rp-ice1', 'Auren Launch', 'ice-rim', 1100, -1590, 0, 7, 17, 2.8], ['rp-ice2', 'Rime Roll', 'ice-rim', 1240, -990, 1, 7, 15, 2.4], ['rp-ice3', 'Blue Flip', 'blue-line', 1400, -1125, -1, 7, 14, 2.2], ['rp-stn', 'Station Step', 'glacier-road', 830, -1100, 0, 6, 13, 2.0],
  ['rp-mesa', 'Mesa Barrel', 'mesa-track', 1690, 100, 1, 7, 15, 2.4], ['rp-dust', 'Dust Devil', 'dusty-cut', 1400, -50, 0, 7, 16, 2.6], ['rp-dry', 'Drygate Dive', 'drygate-road', 700, 180, -1, 6, 14, 2.1], ['rp-ember', 'Coal Hop', 'ember-road', 1100, 150, 0, 6, 13, 2.0],
  ['rp-vine', 'Grape Leap', 'vine-road', -900, 1000, 0, 6, 13, 2.0], ['rp-press', 'Screw Press', 'press-lane', -430, 950, 1, 6, 14, 2.1], ['rp-beach', 'Cove Curl', 'halcyon-drive', -600, 1430, -1, 7, 15, 2.3], ['rp-point', 'Gull Hop', 'halcyon-drive', -1690, 900, 0, 6, 13, 2.0],
  ['rp-pine', 'Resin Roll', 'lodge-track', -1660, 100, 1, 6, 14, 2.1], ['rp-tann', 'Tann Step', 'tann-road', -1230, 420, 0, 6, 12, 1.9], ['rp-arena', 'Kettle Spin', 'arena-way', 850, 580, -1, 7, 15, 2.3], ['rp-orch', 'Apple Cart', 'orchard-road', 1050, 640, 0, 6, 13, 2.0], ['rp-alm', 'Alm Lift', 'alm-road', -900, -930, 0, 6, 13, 2.0],
];
