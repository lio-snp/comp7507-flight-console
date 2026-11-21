/* Orthographic geographic view using local Natural Earth topology and the same route endpoints as the map. */
"use strict";
(() => {
  let coastlines;
  function world() {
    if (!coastlines)
      coastlines = fetch("/geometry/world")
        .then((response) => {
          if (!response.ok) throw Error("Offline basemap could not be read.");
          return response.json();
        })
        .then((topology) => {
          const { scale, translate } = topology.transform;
          const arcs = topology.arcs.map((arc) => {
            let x = 0,
              y = 0;
            return arc.map(([dx, dy]) => [
              (x += dx) * scale[0] + translate[0],
              (y += dy) * scale[1] + translate[1],
            ]);
          });
          function ring(indices) {
            const points = [];
            for (const index of indices) {
              const segment = index < 0 ? [...arcs[~index]].reverse() : arcs[index];
              points.push(...(points.length ? segment.slice(1) : segment));
            }
            return points;
          }
          return topology.objects.countries.geometries.map((g) => ({
            type: g.type,
            coordinates: g.type === "Polygon" ? g.arcs.map(ring) : g.arcs.map((poly) => poly.map(ring)),
          }));
        })
        .catch((error) => {
          coastlines = null;
          throw error;
        });
    return coastlines;
  }

  FlightAtlas.globeView = (layer, refresh) => {
    const projection = d3
      .geoOrthographic()
      .translate([360, 212])
      .rotate([100, -34])
      .scale(305)
      .precision(0.55);
    const path = d3.geoPath(projection),
      sphere = { type: "Sphere" },
      grid = d3.geoGraticule().step([15, 15])();
    let countries = null,
      loading = false,
      failed = false;
    function draw() {
      if (!countries && !loading && !failed) {
        loading = true;
        world()
          .then((features) => {
            countries = features;
            if (layer.isConnected) refresh();
          })
          .catch(() => {
            failed = true;
            if (layer.isConnected) refresh();
          })
          .finally(() => {
            loading = false;
          });
      }
      layer.innerHTML =
        '<path class="ocean-disc" d="' +
        path(sphere) +
        '"/><g class="land">' +
        (countries || [])
          .map((country) => {
            const p = path(country);
            return p ? '<path d="' + p + '"/>' : "";
          })
          .join("") +
        '</g><path class="latitude-grid" d="' +
        path(grid) +
        '"/><path class="limb" d="' +
        path(sphere) +
        '"/>';
      if (failed) layer.innerHTML += '<text x="14" y="24" fill="white">Offline coastlines unavailable</text>';
    }
    function visible(coord) {
      const rotation = projection.rotate();
      return d3.geoDistance(coord, [-rotation[0], -rotation[1]]) < Math.PI / 2;
    }
    const coordinates = (p) => [p[0] < -180 ? p[0] + 360 : p[0], p[1]];
    return {
      draw,
      point(raw) {
        const coord = coordinates(raw);
        return visible(coord) ? projection(coord) : null;
      },
      route(a, b, paired = false) {
        const start = coordinates(a),
          end = coordinates(b);
        const coords = [start,end];
        if (paired) {
          // Shift the midpoint perpendicular to the great circle; reversing the route reverses the offset.
          const middle = d3.geoInterpolate(start,end)(.5);
          const local = d3.geoRotation([-middle[0],-middle[1]]);
          const [x,y] = local(end);
          if (Math.abs(x)+Math.abs(y) > .00001) coords.splice(1,0,local.invert([y*.09,-x*.09]));
        }
        const geometry = path({ type: "LineString", coordinates: coords });
        if (!geometry) return null;
        const mid = d3.geoInterpolate(start, end)(0.61);
        return { geometry, mark: visible(mid) ? projection(mid) : null };
      },
      rotate(dx, dy, initial) {
        projection.rotate([initial[0] + dx, Math.max(-88, Math.min(88, initial[1] - dy))]);
      },
      orientation: () => projection.rotate(),
      preset(name) {
        const [lon, lat, r] = {
          home: [100, 34, 305],
          alaska: [151, 63, 770],
          hawaii: [157, 20.5, 1400],
          full: [100, 34, 193],
        }[name];
        projection.rotate([lon, -lat]).scale(r);
      },
      zoom(factor) {
        projection.scale(Math.max(85, Math.min(2200, projection.scale() / factor)));
      },
      scale: () => projection.scale(),
    };
  };
})();
