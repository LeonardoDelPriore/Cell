// One Cell unit is exactly 5391247 / 10^50 seconds by convention.
// Round absolute boundaries only once, before subtracting them.
const perMs = 10n ** 47n;
const unit = 5391247n;
const round = (n,d) => (n + (n < 0n ? -d : d)/2n)/d;
export const ticks = ms => round(BigInt(ms)*perMs,unit);
const million = 1000000n;

// UTC perihelia, 2022..2032, IMCCE, January 2026, table 1.
// https://www.imcce.fr/newsletter/medias/2026/01/docs/Perihelie_2026_plus.pdf
const starts = [
  "04T06:54:38","04T16:17:28","03T00:38:36","04T13:28:06",
  "03T17:15:38","03T02:32:36","05T12:28:13","02T18:13:25",
  "03T10:12:23","04T20:47:43","03T05:11:11"
].map((stamp,i) => ticks(Date.parse((2022+i)+"-01-"+stamp+"Z")));
const last = starts.length-1;
const mean = round(starts[last]-starts[0],BigInt(last));
// Provisional biological epoch. The 2026 perihelion opens ERA 3430, YEAR 0.
const firstOrbit = 3430n*million-4n;
const floorDiv = (a,b) => a/b - (a%b < 0n ? 1n : 0n);
function boundary(i) {
  if (i < 0n) return starts[0]+i*mean;
  if (i > last) return starts[last]+(i-BigInt(last))*mean;
  return starts[Number(i)];
}

export function timeAt(instant) {
  let i;
  if (instant < starts[0]) i = floorDiv(instant-starts[0],mean);
  else if (instant >= starts[last]) i = BigInt(last)+floorDiv(instant-starts[last],mean);
  else i = BigInt(starts.findIndex(t => t > instant)-1);
  const orbit = firstOrbit+i;
  const era = floorDiv(orbit,million);
  return {ERA:String(era),YEAR:String(orbit-era*million),ELAPSED:String(instant-boundary(i))};
}

export function isTime(t) {
  return t != null && typeof t === "object" && /^-?\d+$/.test(t.ERA)
    && /^\d{1,6}$/.test(t.YEAR) && /^\d+$/.test(t.ELAPSED);
}

export function instantOf(t) {
  const i = BigInt(t.ERA)*million+BigInt(t.YEAR)-firstOrbit;
  return boundary(i)+BigInt(t.ELAPSED);
}
