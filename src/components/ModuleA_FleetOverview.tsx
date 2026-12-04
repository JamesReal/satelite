import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Globe, Map as MapIcon, ArrowUpRight, ShieldAlert, CheckCircle2, AlertTriangle, Radio } from 'lucide-react';
import { computeGroundTrack, getSubsolarPoint, stationVisibilityRadiusDeg } from '../sim/orbits';
import { formatAge, formatCountdown, formatUtcClock } from '../sim/prng';
import { buildEarthTextureCanvas, getLandPolygons } from '../sim/worldGeo';
import { useVigil } from '../store/useVigilStore';
import type { GroundStation, SatelliteMode, SatelliteState } from '../types/vigil';

function modeMeta(mode: SatelliteMode): { label: string; color: string; glyph: string } {
  switch (mode) {
    case 'WARNING':
      return { label: 'Warning', color: 'text-[#EF4444]', glyph: '✖' };
    case 'CAUTION':
      return { label: 'Caution', color: 'text-[#F59E0B]', glyph: '▲' };
    case 'SAFE':
      return { label: 'Safe Mode', color: 'text-[#A855F7]', glyph: '◈' };
    case 'MANEUVER':
      return { label: 'Maneuver', color: 'text-[#3DD6F5]', glyph: '◆' };
    case 'COMMISSIONING':
      return { label: 'Commiss.', color: 'text-[#94A3B8]', glyph: '◎' };
    default:
      return { label: 'Nominal', color: 'text-[#22C55E]', glyph: '●' };
  }
}

function modeHex(mode: SatelliteMode): number {
  switch (mode) {
    case 'WARNING':
      return 0xef4444;
    case 'CAUTION':
      return 0xf59e0b;
    case 'SAFE':
      return 0xa855f7;
    case 'MANEUVER':
      return 0x3dd6f5;
    default:
      return 0x22c55e;
  }
}

function latLonToVec3(latDeg: number, lonDeg: number, radius: number, out: THREE.Vector3): THREE.Vector3 {
  const phi = (90 - latDeg) * (Math.PI / 180);
  const theta = (lonDeg + 180) * (Math.PI / 180);
  out.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
  return out;
}

const GlobeViewport3D: React.FC<{
  satellites: SatelliteState[];
  stations: GroundStation[];
  selectedSatId: string;
  simTimeMs: number;
  onSelectSat: (id: string) => void;
}> = ({ satellites, stations, selectedSatId, simTimeMs, onSelectSat }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const latestDataRef = useRef({ satellites, stations, selectedSatId, simTimeMs, onSelectSat });
  latestDataRef.current = { satellites, stations, selectedSatId, simTimeMs, onSelectSat };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL per threejs skill
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b12);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 1.35, 3.05);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minDistance = 1.65;
    controls.maxDistance = 5.5;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;

    // Lighting rig (sun directional + cool hemisphere fill)
    const hemi = new THREE.HemisphereLight(0x8bb8e8, 0x0b101b, 0.65);
    scene.add(hemi);
    const sunLight = new THREE.DirectionalLight(0xfff6e5, 2.1);
    sunLight.position.set(5, 2, 4);
    scene.add(sunLight);

    // Earth sphere with procedural world-atlas CanvasTexture
    const earthCanvas = buildEarthTextureCanvas(2048, 1024);
    const earthTex = new THREE.CanvasTexture(earthCanvas);
    earthTex.colorSpace = THREE.SRGBColorSpace;
    earthTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const earthGeo = new THREE.SphereGeometry(1, 64, 48);
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.85,
      metalness: 0.05,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    scene.add(earthMesh);

    // Subtle atmospheric horizon rim
    const atmoGeo = new THREE.SphereGeometry(1.018, 48, 36);
    const atmoMat = new THREE.MeshBasicMaterial({
      color: 0x3dd6f5,
      transparent: true,
      opacity: 0.06,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    scene.add(atmoMesh);

    // Night terminator hemisphere shell
    const termGeo = new THREE.SphereGeometry(1.004, 48, 36, 0, Math.PI * 2, 0, Math.PI / 2);
    const termMat = new THREE.MeshBasicMaterial({
      color: 0x020409,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const nightCap = new THREE.Mesh(termGeo, termMat);
    scene.add(nightCap);

    // Ground station markers + visibility cones
    const stationGroup = new THREE.Group();
    scene.add(stationGroup);
    const stationMeshes = new Map<string, { dot: THREE.Mesh; ring: THREE.LineLoop }>();
    const _v = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);

    for (const st of latestDataRef.current.stations) {
      const dotGeo = new THREE.OctahedronGeometry(0.017, 0);
      const dotMat = new THREE.MeshStandardMaterial({
        color: st.status === 'OFFLINE' ? 0xef4444 : 0x3dd6f5,
        emissive: st.status === 'OFFLINE' ? 0xef4444 : 0x3dd6f5,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0.5,
      });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      latLonToVec3(st.lat, st.lon, 1.008, _v);
      dot.position.copy(_v);
      stationGroup.add(dot);

      // Visibility cone circle on sphere surface
      const angRad = (stationVisibilityRadiusDeg(600, st.minElDeg) * Math.PI) / 180;
      const ringPts: THREE.Vector3[] = [];
      const rRing = Math.sin(angRad) * 1.006;
      const hRing = Math.cos(angRad) * 1.006;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * rRing, hRing, Math.sin(a) * rRing));
      }
      const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
      const ringMat = new THREE.LineBasicMaterial({
        color: st.status === 'OFFLINE' ? 0xef4444 : 0x3dd6f5,
        transparent: true,
        opacity: 0.38,
      });
      const ring = new THREE.LineLoop(ringGeo, ringMat);
      const normal = latLonToVec3(st.lat, st.lon, 1, new THREE.Vector3()).normalize();
      ring.quaternion.setFromUnitVectors(_up, normal);
      stationGroup.add(ring);

      stationMeshes.set(st.id, { dot, ring });
    }

    // Composite 4-part satellite bus groups (threejs skill: 3-12 part composite models)
    const satGroup = new THREE.Group();
    scene.add(satGroup);
    const satGroups = new Map<string, { root: THREE.Group; bodyMat: THREE.MeshStandardMaterial; hitMesh: THREE.Mesh }>();
    const hitClickables: THREE.Object3D[] = [];

    const bodyGeo = new THREE.BoxGeometry(0.022, 0.018, 0.026);
    const wingGeo = new THREE.BoxGeometry(0.068, 0.002, 0.016);
    const dishGeo = new THREE.ConeGeometry(0.008, 0.01, 10);
    const hitGeo = new THREE.SphereGeometry(0.048, 8, 8);
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, metalness: 0.65, roughness: 0.25 });
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    for (const sat of latestDataRef.current.satellites) {
      const root = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: modeHex(sat.mode),
        emissive: modeHex(sat.mode),
        emissiveIntensity: 0.35,
        metalness: 0.6,
        roughness: 0.3,
      });
      const bus = new THREE.Mesh(bodyGeo, bodyMat);
      const wings = new THREE.Mesh(wingGeo, panelMat);
      const dish = new THREE.Mesh(dishGeo, bodyMat);
      dish.position.set(0, -0.013, 0);
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.satId = sat.id;
      hitMesh.layers.set(1);

      root.add(bus, wings, dish, hitMesh);
      satGroup.add(root);
      satGroups.set(sat.id, { root, bodyMat, hitMesh });
      hitClickables.push(hitMesh);
    }

    // Ground track lines for selected satellite (past 20m solid, future 90m dashed)
    const trackGroup = new THREE.Group();
    scene.add(trackGroup);
    let pastLine: THREE.Line | null = null;
    let futureLine: THREE.Line | null = null;
    let lastTrackKey = '';

    // Raycaster for satellite clicks
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitClickables, false);
      if (hits.length > 0 && hits[0].object.userData.satId) {
        latestDataRef.current.onSelectSat(hits[0].object.userData.satId as string);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    // Resize handling
    const onResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Pre-allocated helpers for zero-GC render loop
    const _satPos = new THREE.Vector3();
    const _sunVec = new THREE.Vector3();
    const _nadir = new THREE.Vector3();

    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const { satellites: curSats, stations: curStations, selectedSatId: selId, simTimeMs: tMs } = latestDataRef.current;

      // Update solar terminator & key light
      const sub = getSubsolarPoint(tMs);
      latLonToVec3(sub.latDeg, sub.lonDeg, 6.0, _sunVec);
      sunLight.position.copy(_sunVec);
      // Night cap points opposite to sun direction
      _sunVec.normalize().negate();
      nightCap.quaternion.setFromUnitVectors(_up, _sunVec);

      // Update station colors
      for (const st of curStations) {
        const pair = stationMeshes.get(st.id);
        if (!pair) continue;
        const col = st.status === 'OFFLINE' ? 0xef4444 : st.status === 'MAINTENANCE' ? 0xf59e0b : 0x3dd6f5;
        (pair.dot.material as THREE.MeshStandardMaterial).color.setHex(col);
        (pair.dot.material as THREE.MeshStandardMaterial).emissive.setHex(col);
        (pair.ring.material as THREE.LineBasicMaterial).color.setHex(col);
      }

      // Update satellite positions & mode colors
      for (const sat of curSats) {
        const grp = satGroups.get(sat.id);
        if (!grp) continue;
        const r = 1 + sat.position.altKm / 6378.137;
        latLonToVec3(sat.position.latDeg, sat.position.lonDeg, r, _satPos);
        grp.root.position.copy(_satPos);
        _nadir.copy(_satPos).normalize();
        grp.root.quaternion.setFromUnitVectors(_up, _nadir);
        const isSel = sat.id === selId;
        const scale = isSel ? 1.55 : 1.0;
        grp.root.scale.setScalar(scale);
        const hex = modeHex(sat.mode);
        grp.bodyMat.color.setHex(hex);
        grp.bodyMat.emissive.setHex(isSel ? 0x3dd6f5 : hex);
        grp.bodyMat.emissiveIntensity = isSel ? 0.85 : 0.35;
      }

      // Rebuild selected satellite ground track every 20 sim-seconds or selection change
      const trackKey = `${selId}-${Math.floor(tMs / 20000)}`;
      if (trackKey !== lastTrackKey) {
        lastTrackKey = trackKey;
        const selSat = curSats.find((s) => s.id === selId);
        if (selSat) {
          if (pastLine) {
            trackGroup.remove(pastLine);
            pastLine.geometry.dispose();
          }
          if (futureLine) {
            trackGroup.remove(futureLine);
            futureLine.geometry.dispose();
          }
          const track = computeGroundTrack(selSat.tle, tMs, 20, 90, 90);
          const pastPts = track.past.map((pt) =>
            latLonToVec3(pt.latDeg, pt.lonDeg, 1 + pt.altKm / 6378.137, new THREE.Vector3())
          );
          const futPts = track.future.map((pt) =>
            latLonToVec3(pt.latDeg, pt.lonDeg, 1 + pt.altKm / 6378.137, new THREE.Vector3())
          );

          pastLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pastPts),
            new THREE.LineBasicMaterial({ color: 0x3dd6f5, transparent: true, opacity: 0.9 })
          );
          const futGeo = new THREE.BufferGeometry().setFromPoints(futPts);
          const futMat = new THREE.LineDashedMaterial({
            color: 0x94a3b8,
            dashSize: 0.04,
            gapSize: 0.025,
            transparent: true,
            opacity: 0.75,
          });
          futureLine = new THREE.Line(futGeo, futMat);
          futureLine.computeLineDistances();

          trackGroup.add(pastLine, futureLine);
        }
      }

      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      controls.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      earthTex.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      termGeo.dispose();
      termMat.dispose();
      bodyGeo.dispose();
      wingGeo.dispose();
      dishGeo.dispose();
      hitGeo.dispose();
      panelMat.dispose();
      hitMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="w-full h-full relative" />;
};

const MapViewport2D: React.FC<{
  satellites: SatelliteState[];
  stations: GroundStation[];
  selectedSatId: string;
  simTimeMs: number;
  onSelectSat: (id: string) => void;
}> = ({ satellites, stations, selectedSatId, simTimeMs, onSelectSat }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const polygons = useMemo(() => getLandPolygons(), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#09111E';
    ctx.fillRect(0, 0, w, h);

    // Graticule
    ctx.strokeStyle = 'rgba(61, 214, 245, 0.08)';
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 30) {
      const x = ((lon + 180) / 360) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Landmasses
    ctx.fillStyle = '#162235';
    ctx.strokeStyle = '#334E6F';
    ctx.lineWidth = 1;
    for (const poly of polygons) {
      ctx.beginPath();
      for (const ring of poly) {
        for (let i = 0; i < ring.length; i++) {
          const [lon, lat] = ring[i];
          const x = ((lon + 180) / 360) * w;
          const y = ((90 - lat) / 180) * h;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
      ctx.stroke();
    }

    // Day/night terminator overlay
    const sub = getSubsolarPoint(simTimeMs);
    const subLatRad = (sub.latDeg * Math.PI) / 180;
    const subLonRad = (sub.lonDeg * Math.PI) / 180;
    ctx.fillStyle = 'rgba(2, 4, 10, 0.48)';
    ctx.beginPath();
    for (let px = 0; px <= w; px += 6) {
      const lon = (px / w) * 360 - 180;
      const lonRad = (lon * Math.PI) / 180;
      // Terminator latitude: tan(lat) = -cos(lon - subLon) / tan(subLat)
      const tanSub = Math.abs(Math.tan(subLatRad)) < 0.01 ? 0.01 : Math.tan(subLatRad);
      const termLatRad = Math.atan(-Math.cos(lonRad - subLonRad) / tanSub);
      const termLat = (termLatRad * 180) / Math.PI;
      const py = ((90 - termLat) / 180) * h;
      if (px === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    if (sub.latDeg >= 0) {
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
    } else {
      ctx.lineTo(w, 0);
      ctx.lineTo(0, 0);
    }
    ctx.closePath();
    ctx.fill();

    // Ground stations & visibility cones
    const visDeg = stationVisibilityRadiusDeg(600, 10);
    for (const st of stations) {
      const x = ((st.lon + 180) / 360) * w;
      const y = ((90 - st.lat) / 180) * h;
      const col = st.status === 'OFFLINE' ? '#EF4444' : st.status === 'MAINTENANCE' ? '#F59E0B' : '#3DD6F5';
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.ellipse(x, y, (visDeg / 360) * w / Math.max(0.35, Math.cos((st.lat * Math.PI) / 180)), (visDeg / 180) * h, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = col;
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(st.id, x + 6, y + 3);
    }

    // Selected satellite ground track (past 20m solid, future 90m dashed)
    const selSat = satellites.find((s) => s.id === selectedSatId);
    if (selSat) {
      const track = computeGroundTrack(selSat.tle, simTimeMs, 20, 90, 90);
      const drawTrack = (pts: typeof track.past, dashed: boolean, color: string) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = dashed ? 1.4 : 2;
        if (dashed) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const x = ((pts[i].lonDeg + 180) / 360) * w;
          const y = ((90 - pts[i].latDeg) / 180) * h;
          if (i === 0 || Math.abs(pts[i].lonDeg - pts[i - 1].lonDeg) > 180) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();
      };
      drawTrack(track.past, false, '#3DD6F5');
      drawTrack(track.future, true, '#94A3B8');
    }

    // Satellite markers
    for (const sat of satellites) {
      const x = ((sat.position.lonDeg + 180) / 360) * w;
      const y = ((90 - sat.position.latDeg) / 180) * h;
      const isSel = sat.id === selectedSatId;
      const hex = `#${modeHex(sat.mode).toString(16).padStart(6, '0')}`;

      if (isSel) {
        ctx.strokeStyle = '#3DD6F5';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.arc(x, y, isSel ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isSel ? '#3DD6F5' : '#CBD5E1';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(sat.id.replace('KESTREL-', 'K').replace('TALON-', 'T'), x + 6, y - 4);
    }
  }, [polygons, satellites, stations, selectedSatId, simTimeMs]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const cy = ((e.clientY - rect.top) / rect.height) * canvas.height;
    let bestId: string | null = null;
    let bestDist = 28;
    for (const sat of satellites) {
      const sx = ((sat.position.lonDeg + 180) / 360) * canvas.width;
      const sy = ((90 - sat.position.latDeg) / 180) * canvas.height;
      const d = Math.hypot(cx - sx, cy - sy);
      if (d < bestDist) {
        bestDist = d;
        bestId = sat.id;
      }
    }
    if (bestId) onSelectSat(bestId);
  };

  return (
    <canvas
      ref={canvasRef}
      width={1000}
      height={500}
      onClick={handleCanvasClick}
      className="w-full h-full object-contain cursor-crosshair bg-[#09111E]"
    />
  );
};

export const ModuleA_FleetOverview: React.FC = () => {
  const {
    satellites,
    stations,
    passes,
    anomalies,
    metrics,
    simTimeMs,
    selectedSatId,
    setSelectedSatId,
    setActiveModule,
    guidedNarration,
    dismissNarration,
  } = useVigil();

  const [viewMode, setViewMode] = useState<'3D' | '2D'>('3D');
  const [planeFilter, setPlaneFilter] = useState<'ALL' | 'KESTREL' | 'TALON'>('ALL');

  const filteredSats = useMemo(() => {
    if (planeFilter === 'KESTREL') return satellites.filter((s) => s.mission === 'kestrel-ir');
    if (planeFilter === 'TALON') return satellites.filter((s) => s.mission === 'talon-rf');
    return satellites;
  }, [satellites, planeFilter]);

  const selectedSat = satellites.find((s) => s.id === selectedSatId) ?? satellites[0];

  // KPI computations
  const availableSats = satellites.filter((s) => s.mode !== 'SAFE').length;
  const fleetAvailPct = ((availableSats / satellites.length) * 100).toFixed(1);
  const activeAnomalies = anomalies.filter((a) => a.state !== 'RESOLVED').length;
  const passesNext6h = passes.filter(
    (p) => p.assigned && !p.conflict && p.aosMs >= simTimeMs && p.aosMs <= simTimeMs + 6 * 3600 * 1000
  ).length;
  const downlinkedTodayGb = satellites.reduce((acc, s) => acc + s.dataDownlinkedGbToday, 0).toFixed(1);

  const timelineStartMs = simTimeMs - 1 * 3600 * 1000;
  const timelineSpanMs = 12 * 3600 * 1000; // 12h clear swimlane window

  return (
    <div className="h-full flex flex-col gap-3 p-4 overflow-y-auto">
      {/* Guided Narration Banner (Rough Shift) */}
      {guidedNarration && (
        <div className="bg-[#121826] border border-[#3DD6F5]/40 rounded px-3.5 py-2 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5 text-[#E6EDF6]">
            <Radio className="w-4 h-4 text-[#3DD6F5] shrink-0" />
            <span>{guidedNarration}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeAnomalies > 0 && (
              <button
                type="button"
                onClick={() => setActiveModule('anomalies')}
                className="px-2.5 py-1 bg-[#3DD6F5]/15 text-[#3DD6F5] hover:bg-[#3DD6F5]/25 rounded font-medium whitespace-nowrap"
              >
                Open Anomaly Center
              </button>
            )}
            <button
              type="button"
              onClick={dismissNarration}
              className="text-[#8FA0B8] hover:text-[#E6EDF6] px-1.5 py-0.5"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 shrink-0">
        <div className="bg-[#121826] border border-[#1E293B] rounded px-3 py-2">
          <div className="text-[11px] text-[#8FA0B8]">Fleet Availability</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#22C55E] mt-0.5">{fleetAvailPct}%</div>
        </div>
        <button
          type="button"
          onClick={() => setActiveModule('anomalies')}
          className="bg-[#121826] border border-[#1E293B] hover:border-[#2B3A52] rounded px-3 py-2 text-left transition-colors"
        >
          <div className="text-[11px] text-[#8FA0B8]">Active Anomalies</div>
          <div className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${activeAnomalies > 0 ? 'text-[#F59E0B]' : 'text-[#E6EDF6]'}`}>
            {activeAnomalies}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setActiveModule('scheduler')}
          className="bg-[#121826] border border-[#1E293B] hover:border-[#2B3A52] rounded px-3 py-2 text-left transition-colors"
        >
          <div className="text-[11px] text-[#8FA0B8]">Passes Next 6 h</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF6] mt-0.5">{passesNext6h}</div>
        </button>
        <div className="bg-[#121826] border border-[#1E293B] rounded px-3 py-2">
          <div className="text-[11px] text-[#8FA0B8]">Downlinked Today</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#3DD6F5] mt-0.5">{downlinkedTodayGb} GB</div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded px-3 py-2">
          <div className="text-[11px] text-[#8FA0B8]">Auto Actions Today</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF6] mt-0.5">{metrics.autoStepsCount}</div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded px-3 py-2">
          <div className="text-[11px] text-[#8FA0B8]">Op-Min Saved Today</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#22C55E] mt-0.5">{metrics.operatorMinutesSaved} min</div>
        </div>
      </div>

      {/* Main Split: Fleet List (left) + 3D/2D Orbital Viewport (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[380px] flex-1">
        {/* Fleet List Panel */}
        <div className="lg:col-span-4 bg-[#121826] border border-[#1E293B] rounded flex flex-col min-h-[340px]">
          <div className="px-3 py-2 border-b border-[#1E293B] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#E6EDF6]">Fleet Manifest ({filteredSats.length})</span>
            <div className="flex items-center gap-1 bg-[#0B0F17] border border-[#1E293B] rounded p-0.5 text-[11px]">
              {(['ALL', 'KESTREL', 'TALON'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setPlaneFilter(f)}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    planeFilter === f ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8] hover:text-[#E6EDF6]'
                  }`}
                >
                  {f === 'ALL' ? 'All' : f === 'KESTREL' ? 'Kestrel' : 'Talon'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-[#1E293B]/60">
            {filteredSats.map((sat) => {
              const meta = modeMeta(sat.mode);
              const isSelected = sat.id === selectedSatId;
              const aosCountdown = sat.nextAosMs ? formatCountdown(sat.nextAosMs - simTimeMs) : '--:--';
              const lastContact = sat.inContactStationId
                ? `LIVE ${sat.inContactStationId}`
                : formatAge(simTimeMs - sat.lastContactMs);

              return (
                <div
                  key={sat.id}
                  onClick={() => setSelectedSatId(sat.id)}
                  className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#172133]' : 'hover:bg-[#151D2D]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#E6EDF6]">{sat.id}</span>
                      <span className="text-[11px] text-[#64748B]">P{sat.plane}</span>
                      <span className={`text-[11px] font-medium ${meta.color}`}>
                        {meta.glyph} {meta.label}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#8FA0B8] mt-0.5 flex items-center gap-2">
                      <span>AOS {sat.nextAosStationId ?? '---'} {aosCountdown}</span>
                      <span aria-hidden="true">·</span>
                      <span className={sat.inContactStationId ? 'text-[#3DD6F5]' : ''}>{lastContact}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="font-mono text-xs font-semibold tabular-nums text-[#E6EDF6]">{sat.health}</div>
                      <div className="text-[10px] text-[#64748B]">Health</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSatId(sat.id);
                        setActiveModule('satellite');
                      }}
                      title={`Inspect ${sat.id} telemetry`}
                      className="p-1.5 rounded border border-[#1E293B] hover:border-[#3DD6F5]/60 text-[#94A3B8] hover:text-[#3DD6F5] transition-colors"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3D Globe / 2D Map Stage */}
        <div className="lg:col-span-8 bg-[#09111E] border border-[#1E293B] rounded flex flex-col relative overflow-hidden min-h-[340px]">
          <div className="px-3 py-2 bg-[#121826] border-b border-[#1E293B] flex items-center justify-between gap-3 z-10">
            <div className="flex items-center gap-3 text-xs min-w-0">
              <span className="font-mono font-semibold text-[#3DD6F5]">{selectedSat.id}</span>
              <span className="text-[#8FA0B8] hidden sm:inline truncate">{selectedSat.roleLabel}</span>
              <span className="font-mono tabular-nums text-[11px] text-[#94A3B8]">
                {selectedSat.position.latDeg.toFixed(1)}°, {selectedSat.position.lonDeg.toFixed(1)}° · {selectedSat.position.altKm.toFixed(0)} km · {selectedSat.position.inEclipse ? 'ECLIPSE' : 'SUNLIT'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center bg-[#0B0F17] border border-[#1E293B] rounded p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode('3D')}
                  className={`px-2 py-0.5 rounded flex items-center gap-1 ${
                    viewMode === '3D' ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8] hover:text-[#E6EDF6]'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  <span>3D Globe</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('2D')}
                  className={`px-2 py-0.5 rounded flex items-center gap-1 ${
                    viewMode === '2D' ? 'bg-[#1E293B] text-[#3DD6F5]' : 'text-[#8FA0B8] hover:text-[#E6EDF6]'
                  }`}
                >
                  <MapIcon className="w-3 h-3" />
                  <span>2D Map</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveModule('satellite')}
                className="px-2.5 py-1 text-xs font-medium bg-[#171F30] hover:bg-[#1E293B] border border-[#2B3A52] text-[#E6EDF6] rounded whitespace-nowrap"
              >
                Inspect Telemetry
              </button>
            </div>
          </div>

          <div className="flex-1 relative min-h-[280px]">
            {viewMode === '3D' ? (
              <GlobeViewport3D
                satellites={satellites}
                stations={stations}
                selectedSatId={selectedSatId}
                simTimeMs={simTimeMs}
                onSelectSat={setSelectedSatId}
              />
            ) : (
              <MapViewport2D
                satellites={satellites}
                stations={stations}
                selectedSatId={selectedSatId}
                simTimeMs={simTimeMs}
                onSelectSat={setSelectedSatId}
              />
            )}

            {/* Compact legend bar */}
            <div className="absolute bottom-2.5 left-3 bg-[#0E131D]/90 border border-[#1E293B] rounded px-2.5 py-1 flex items-center gap-3 text-[11px] font-mono text-[#94A3B8] pointer-events-none">
              <span className="flex items-center gap-1 text-[#22C55E]"><CheckCircle2 className="w-3 h-3" /> Nominal</span>
              <span className="flex items-center gap-1 text-[#F59E0B]"><AlertTriangle className="w-3 h-3" /> Caution</span>
              <span className="flex items-center gap-1 text-[#EF4444]"><ShieldAlert className="w-3 h-3" /> Warning</span>
              <span className="hidden sm:inline text-[#3DD6F5]">── Past 20m</span>
              <span className="hidden sm:inline text-[#94A3B8]">- - Next 90m</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 12h Mission Timeline Swimlane */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 shrink-0">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-semibold text-[#E6EDF6]">
            Mission Timeline Swimlane · Next 11h Passes & Ground Stations
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-[#8FA0B8]">
            {stations.map((st) => (
              <span key={st.id} className={st.status === 'OFFLINE' ? 'text-[#EF4444]' : st.status === 'MAINTENANCE' ? 'text-[#F59E0B]' : 'text-[#94A3B8]'}>
                {st.id}: {st.status}
              </span>
            ))}
          </div>
        </div>

        <div className="relative space-y-1">
          {/* Now marker */}
          <div
            className="absolute top-0 bottom-0 w-px bg-[#3DD6F5] z-10 pointer-events-none"
            style={{ left: `${((simTimeMs - timelineStartMs) / timelineSpanMs) * 100}%` }}
          >
            <span className="text-[9px] font-mono text-[#3DD6F5] bg-[#0B0F17] px-1 -ml-3 -top-3 relative">NOW</span>
          </div>

          {satellites.slice(0, 6).map((sat) => {
            const satPasses = passes.filter(
              (p) =>
                p.satId === sat.id &&
                p.assigned &&
                p.losMs >= timelineStartMs &&
                p.aosMs <= timelineStartMs + timelineSpanMs
            );
            return (
              <div key={sat.id} className="flex items-center gap-2 h-4">
                <button
                  type="button"
                  onClick={() => setSelectedSatId(sat.id)}
                  className={`w-24 text-left font-mono text-[11px] truncate ${
                    sat.id === selectedSatId ? 'text-[#3DD6F5] font-semibold' : 'text-[#94A3B8]'
                  }`}
                >
                  {sat.id}
                </button>
                <div className="flex-1 h-3 bg-[#0B0F17] border border-[#1E293B] rounded-sm relative overflow-hidden">
                  {satPasses.map((p) => {
                    const leftPct = Math.max(0, ((p.aosMs - timelineStartMs) / timelineSpanMs) * 100);
                    const widthPct = Math.max(0.8, ((p.losMs - p.aosMs) / timelineSpanMs) * 100);
                    return (
                      <div
                        key={p.id}
                        title={`${p.id} · ${p.stationId} · ${formatUtcClock(p.aosMs)} UTC · El ${p.maxElDeg}°`}
                        className={`absolute top-0 bottom-0 rounded-xs ${
                          p.conflict ? 'bg-[#EF4444]/75' : 'bg-[#3DD6F5]/65'
                        }`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
