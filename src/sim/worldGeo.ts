import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import land110m from 'world-atlas/land-110m.json';

export type LonLatRing = Array<[number, number]>;
export type LandPolygon = LonLatRing[];

let cachedLandPolygons: LandPolygon[] | null = null;

export function getLandPolygons(): LandPolygon[] {
  if (cachedLandPolygons) return cachedLandPolygons;
  const topo = land110m as unknown as Topology<{
    land: GeometryCollection;
  }>;
  const geo = feature(topo, topo.objects.land);
  const polygons: LandPolygon[] = [];

  const extractCoords = (geom: GeoJSON.Geometry) => {
    if (geom.type === 'Polygon') {
      polygons.push(geom.coordinates as LandPolygon);
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) {
        polygons.push(poly as LandPolygon);
      }
    } else if (geom.type === 'GeometryCollection') {
      for (const g of geom.geometries) extractCoords(g);
    }
  };

  for (const f of geo.features) {
    if (f.geometry) extractCoords(f.geometry);
  }

  cachedLandPolygons = polygons;
  return polygons;
}

/**
 * Generates an equirectangular procedural Earth canvas texture (2048x1024)
 * styled for dark mission control: deep ocean slate, subtle bathymetry grid,
 * crisp landmass fill, and hairline coastlines.
 */
export function buildEarthTextureCanvas(width = 2048, height = 1024): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Deep orbital ocean base
  ctx.fillStyle = '#09111E';
  ctx.fillRect(0, 0, width, height);

  // Subtle lat/lon graticule
  ctx.strokeStyle = 'rgba(61, 214, 245, 0.08)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Equator slightly stronger
  ctx.strokeStyle = 'rgba(61, 214, 245, 0.16)';
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  const polygons = getLandPolygons();
  ctx.fillStyle = '#162235';
  ctx.strokeStyle = '#334E6F';
  ctx.lineWidth = 1.25;

  for (const poly of polygons) {
    ctx.beginPath();
    for (const ring of poly) {
      for (let i = 0; i < ring.length; i++) {
        const [lon, lat] = ring[i];
        const x = ((lon + 180) / 360) * width;
        const y = ((90 - lat) / 180) * height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');
    ctx.stroke();
  }

  return canvas;
}
