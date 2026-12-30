// One logical pixel per texel, including the blood spray below the row.
export const PITCH = 22;
export const PER_ROW = 16;
export const ROW_GAP = 30;
export const ROW_WIDTH = PITCH * PER_ROW + 12;
export const ROW_HEIGHT = 52 + ROW_GAP;
export const SIZE = 18;
export const HEIGHT = 22;
export const TOP = 10 + ROW_GAP;

// Aortic arch, pulmonary trunk and the diagonal coronary groove.
const muscle = [
  "       # ##       ",
  "     ##5#75# #    ",
  "  ## #752643#6#   ",
  " #86#256666542#   ",
  " #94#461122343#   ",
  " #92451#899213### ",
  "  #331#9865442675#",
  "  #45489532233321#",
  " #67559812666542# ",
  "#6776531367665421#",
  "#5754124665544431#",
  "#4521366543344431#",
  "#3145654324333321#",
  "#2345543235333321#",
  " #34432134432321# ",
  " #23413244323221# ",
  "  #213343322321#  ",
  "   #23332223221#  ",
  "    #122223221#   ",
  "      #112221#    ",
  "        #111#     ",
  "         ###      ",
];
export const seam = [9, 9, 8, 8, 9, 10, 9, 8, 7, 8, 9, 8, 7, 6, 7, 8, 9, 8, 8, 9, 10, 10];
const blood = [
  "#10090e",
  "#450d20",
  "#811128",
  "#bb1428",
  "#c22529",
  "#d8372b",
  "#ee6040",
  "#f89466",
  "#584465",
  "#bc92a0",
];
const ash = [
  "#0e0b0e",
  "#392931",
  "#261c25",
  "#1d171e",
  "#241c22",
  "#312831",
  "#514448",
  "#887367",
  "#393039",
  "#61514d",
];

export const enum Ink {
  Empty,
  Half,
  Full,
  Flash,
  Poison,
  Cinder,
  Frost,
  Gold,
  Left,
  Right,
}
const colors = [
  ash,
  blood,
  blood,
  [
    "#3b1620",
    "#c74332",
    "#db5e3d",
    "#e67649",
    "#ef9560",
    "#f5ab6e",
    "#ffc38c",
    "#ffcf99",
    "#ff7640",
    "#e99660",
  ],
  [
    "#161017",
    "#3b2232",
    "#524131",
    "#748330",
    "#8b9d32",
    "#a1b43f",
    "#bad258",
    "#d1d97b",
    "#63526a",
    "#bba879",
  ],
  [
    "#1c1017",
    "#511329",
    "#852a16",
    "#ee5316",
    "#ff831b",
    "#e99124",
    "#f7b83b",
    "#ffcc69",
    "#db4c1f",
    "#e8a02e",
  ],
  [
    "#110e1b",
    "#382943",
    "#5b4970",
    "#837495",
    "#9b95b0",
    "#bbbdd6",
    "#ecedf5",
    "#fffbee",
    "#ab91c9",
    "#fff6ec",
  ],
  [
    "#271217",
    "#642b1b",
    "#934329",
    "#d5883b",
    "#ffd06b",
    "#fff2ab",
    "#fff8c6",
    "#ffffff",
    "#da9248",
    "#ffe3a6",
  ],
  blood,
  blood,
];

// Bake once. Both renderers and the map overlay sample the same little atlas.
export function makeHeartArt() {
  const sheet = document.createElement("canvas");
  sheet.width = colors.length * SIZE;
  sheet.height = HEIGHT;
  const c = sheet.getContext("2d")!;
  for (let frame = 0; frame < colors.length; frame++) {
    for (let y = 0; y < HEIGHT; y++) {
      const row = muscle[y]!;
      const cut = seam[y]!;
      for (let x = 0; x < SIZE; x++) {
        const mark = row[x];
        if (!mark || mark === " ") continue;
        const left = x < cut;
        if ((frame === Ink.Left && !left) || (frame === Ink.Right && left)) continue;
        const dead = frame === Ink.Empty || (frame === Ink.Half && !left);
        const ink = dead ? ash : colors[frame]!;
        const tone = mark === "#" ? 0 : Number(mark);
        const edge = row[x - 1] === "#" || row[x + 1] === "#" || muscle[y - 1]?.[x] === "#";
        let color = dead && tone && edge ? (y < 12 ? "#998377" : "#5a4647") : ink[tone]!;
        if (dead && x === cut) color = "#090609";
        if (dead && x === cut + 1 && tone) color = "#705454";
        if (frame === Ink.Half && x === cut - 1 && tone)
          color = y % 3 === 0 ? "#e47150" : "#bf352f";
        c.fillStyle = color;
        c.fillRect(frame * SIZE + x, y, 1, 1);
      }
    }
  }
  return sheet;
}
