// Each glyph contains one hexadecimal bit mask per row, most significant pixel first.
const glyphs = new Map(("A:0E11111F111111 B:1E11111E11111E C:0E11101010110E D:1E11111111111E E:1F10101E10101F F:1F10101E101010 G:0E11101711110F H:1111111F111111 I:0E04040404040E J:0702020212120C K:11121418141211 L:1010101010101F M:111B1515111111 N:11191513111111 O:0E11111111110E P:1E11111E101010 Q:0E11111115120D R:1E11111E141211 S:0F10100E01011E T:1F040404040404 U:1111111111110E V:11111111110A04 W:11111115151B11 X:11110A040A1111 Y:11110A04040404 Z:1F01020408101F\na:00000E010F110F b:1010161911111E c:00000E1110110E d:01010D1311110F e:00000E111F100E f:0609081C080808 g:00000F11110F011E h:10101619111111 i:04000C0404040E j:0200060202120C k:10101214181412 l:0C04040404040E m:00001A15151515 n:00001619111111 o:00000E1111110E p:00001E11111E10 q:00000F11110F01 r:00001619101010 s:00000F100E011E t:08081C08080906 u:0000111111130D v:00001111110A04 w:0000111115150A x:0000110A040A11 y:00001111110F011E z:00001F0204081F\n0:0E11131519110E 1:040C040404040E 2:0E11010204081F 3:1E01010601011E 4:02060A121F0202 5:1F10101E01011E 6:0608101E11110E 7:1F010204080808 8:0E11110E11110E 9:0E11110F01020C\n?:0E110102040004 !:04040404040004 .:00000000000004 ,:00000000000408 -:0000001F000000 ::00040000040000").split(/\s+/).map((entry) => [
  entry[0], entry.slice(2).match(/../g).map((row) => Number.parseInt(row, 16).toString(2).padStart(5, "0")),
]));
const blank = "00000";
const glyphHeight = 8;

export function bitmapGlyph(symbol) {
  return { symbol, pixels: symbol === " " ? [] : glyphs.get(symbol) ?? glyphs.get("?") };
}

export function encodePixels(tiles) {
  const text = tiles.map((tile) => tile.symbol).join("");
  const lines = [[]];
  for (const tile of tiles) {
    if (tile.symbol === "\r") continue;
    if (tile.symbol === "\n") lines.push([]);
    else lines.at(-1).push(tile);
  }
  const columns = lines.reduce((max, line) => Math.max(max, line.length), 1);
  const width = columns * 6 - 1;
  const rows = [];
  for (const [index, line] of lines.entries()) {
    if (index) rows.push("0".repeat(width));
    const masks = line.map((tile) => tile.pixels);
    for (let row = 0; row < glyphHeight; row += 1) {
      rows.push(masks.map((glyph) => glyph[row] ?? blank).join("0").padEnd(width, "0"));
    }
  }
  return { type: "pixels", text, width, height: rows.length, rows };
}
