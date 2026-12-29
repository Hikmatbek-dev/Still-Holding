// One-off generator: node scripts/build-geo.mjs. Its output is committed.
// World outline as an SVG, and for each country the centre and the size of the random shift.
import { readFileSync, writeFileSync } from "node:fs";
import { geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import countries from "world-countries";

const W = 1000;
const TOP = 84; // the map shows latitudes 84N to 57S: no Antarctica
const BOTTOM = -57;
const scale = W / 360;
const project = ([lon, lat]) => [Math.round((lon + 180) * scale * 10) / 10, Math.round((TOP - lat) * scale * 10) / 10];
const height = Math.round((TOP - BOTTOM) * scale);

const topo = JSON.parse(readFileSync("node_modules/world-atlas/land-110m.json", "utf8"));
// d3 cuts shapes at the 180th meridian; drawing them naively leaves stripes across the map.
const equirectangular = geoEquirectangular()
  .scale(W / (2 * Math.PI))
  .translate([W / 2, TOP * scale])
  .clipExtent([[0, 0], [W, height]]);
let d = "";
let last = null;
geoPath(equirectangular, {
  // Whole pixels and relative steps keep the file small.
  moveTo(x, y) {
    last = [Math.round(x), Math.round(y)];
    d += `M${last[0]} ${last[1]}l`;
  },
  lineTo(x, y) {
    const [nx, ny] = [Math.round(x), Math.round(y)];
    if (nx !== last[0] || ny !== last[1]) d += `${nx - last[0]} ${ny - last[1]} `;
    last = [nx, ny];
  },
  closePath() {
    d += "z";
  },
})(feature(topo, topo.objects.land));
d = d.replace(/M\d+ \d+lz/g, "");
writeFileSync("src/web/world.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}"><path fill="#2b2b2b" d="${d}"/></svg>\n`);

const geo = {};
for (const c of [...countries].sort((a, b) => a.cca2.localeCompare(b.cca2))) {
  const [x, y] = project([c.latlng[1], c.latlng[0]]);
  geo[c.cca2] = [Math.round(x), Math.round(y), Math.round(Math.min(6, Math.sqrt(Math.max(c.area, 0)) / 111 / 4) * scale)];
}
writeFileSync("src/shared/geo.json", JSON.stringify(geo) + "\n");
console.log({ height, countries: Object.keys(geo).length });
