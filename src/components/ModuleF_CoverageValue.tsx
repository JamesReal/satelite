import React, { useEffect, useMemo, useRef } from 'react';
import { Flame, Play, RefreshCw } from 'lucide-react';
import { formatUtcClock } from '../sim/prng';
import { getLandPolygons } from '../sim/worldGeo';
import { useVigil } from '../store/useVigilStore';

export const ModuleF_CoverageValue: React.FC = () => {
  const { satellites, fireEvents, triggerFireReplay, simTimeMs } = useVigil();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const polygons = useMemo(() => getLandPolygons(), []);

  const activeKestrels = satellites.filter((s) => s.mission === 'kestrel-ir' && s.mode !== 'SAFE');
  const degradedFactor = 12 / Math.max(1, activeKestrels.length);
  const globalRevisitMin = Math.round(68 * degradedFactor);
  const fireBeltRevisitMin = Math.round(44 * degradedFactor);

  const latencies = fireEvents
    .filter((f) => f.alertSentAtMs !== null)
    .map((f) => Math.round((f.alertSentAtMs! - f.ignitedAtMs) / 60000))
    .sort((a, b) => a - b);

  const medianLatency = latencies.length > 0 ? latencies[Math.floor(latencies.length / 2)] : Math.round(14 * degradedFactor);
  const p95Latency = latencies.length > 0 ? latencies[latencies.length - 1] : Math.round(24 * degradedFactor);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#09111E';
    ctx.fillRect(0, 0, w, h);

    // Revisit-time heatmap grid (1,500 km swath assumption across latitude bands & plane count)
    const cols = 72;
    const rows = 36;
    const cellW = w / cols;
    const cellH = h / rows;
    const activeRatio = activeKestrels.length / 12;

    for (let r = 0; r < rows; r++) {
      const lat = 90 - (r + 0.5) * (180 / rows);
      const absLat = Math.abs(lat);
      // SSO convergence boosts high-latitude revisit; equator has wider revisit unless full constellation
      const latGain = 1 - Math.min(0.65, (absLat / 90) * 0.65);
      const revisitScore = Math.max(0.15, Math.min(1, activeRatio * (1.15 - latGain * 0.55)));
      const alpha = 0.08 + revisitScore * 0.34;
      ctx.fillStyle =
        revisitScore > 0.65
          ? `rgba(61, 214, 245, ${alpha})`
          : revisitScore > 0.42
          ? `rgba(34, 197, 94, ${alpha})`
          : `rgba(245, 158, 11, ${alpha})`;

      for (let c = 0; c < cols; c++) {
        ctx.fillRect(c * cellW, r * cellH, cellW - 0.5, cellH - 0.5);
      }
    }

    // Coastlines
    ctx.strokeStyle = '#64748B';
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
      ctx.stroke();
    }

    // Swath footprint circles for active Kestrel satellites
    for (const sat of activeKestrels) {
      const x = ((sat.position.lonDeg + 180) / 360) * w;
      const y = ((90 - sat.position.latDeg) / 180) * h;
      ctx.strokeStyle = 'rgba(61, 214, 245, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#3DD6F5';
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fire ignition markers
    for (const f of fireEvents) {
      const x = ((f.lon + 180) / 360) * w;
      const y = ((90 - f.lat) / 180) * h;
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#F1F5F9';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(f.id, x + 10, y + 3);
    }
  }, [activeKestrels, fireEvents, polygons]);

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-[#E6EDF6] flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#F59E0B]" />
            <span>Constellation Coverage & Wildfire Detection Value</span>
          </h1>
          <p className="text-xs text-[#8FA0B8] mt-0.5">
            Simulated 1,500 km IR swath revisit heatmap · Links spacecraft availability directly to ignition-to-alert latency
          </p>
        </div>

        <button
          type="button"
          onClick={triggerFireReplay}
          className="px-3.5 py-1.5 text-xs font-semibold bg-[#F59E0B] hover:bg-[#fbbf24] text-[#070B12] rounded flex items-center gap-1.5 whitespace-nowrap"
        >
          {fireEvents.length > 0 ? <RefreshCw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>Run Wildfire Detection Replay</span>
        </button>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Active IR Payloads</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF6] mt-0.5">
            {activeKestrels.length} / 12
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Global Mean Revisit</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#3DD6F5] mt-0.5">
            {globalRevisitMin} min
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Fire-Belt Mean Revisit</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#22C55E] mt-0.5">
            {fireBeltRevisitMin} min
          </div>
        </div>
        <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
          <div className="text-[11px] text-[#8FA0B8]">Alert Latency (Med / p95)</div>
          <div className="text-lg font-mono font-semibold tabular-nums text-[#F59E0B] mt-0.5">
            {medianLatency}m / {p95Latency}m
          </div>
        </div>
      </div>

      {/* Revisit Heatmap Canvas */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#E6EDF6]">Global Revisit Heatmap & Instantaneous 1,500 km Swaths</span>
          <div className="flex items-center gap-3 font-mono text-[11px] text-[#8FA0B8]">
            <span className="text-[#3DD6F5]">■ &lt;45m revisit</span>
            <span className="text-[#22C55E]">■ 45–80m revisit</span>
            <span className="text-[#F59E0B]">■ &gt;80m revisit</span>
            <span className="text-[#EF4444]">● Simulated Ignition</span>
          </div>
        </div>
        <canvas ref={canvasRef} width={960} height={420} className="w-full max-h-[340px] object-contain rounded border border-[#1E293B]" />
      </div>

      {/* Wildfire Detection Replay Table */}
      <div className="bg-[#121826] border border-[#1E293B] rounded p-3">
        <div className="text-xs font-semibold text-[#E6EDF6] mb-2">
          Simulated Wildfire Ignition-to-Alert Trace (Current UTC {formatUtcClock(simTimeMs)})
        </div>
        {fireEvents.length === 0 ? (
          <div className="text-xs text-[#64748B] py-2">
            Click "Run Wildfire Detection Replay" above to drop 5 simulated ignitions and trace overpass detection → ground downlink → alert latency.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[#1E293B] text-[#8FA0B8] font-sans">
                  <th className="py-2 px-2.5">Event</th>
                  <th className="py-2 px-2.5">Watchbox Region</th>
                  <th className="py-2 px-2.5">Detecting Vehicle</th>
                  <th className="py-2 px-2.5">Overpass</th>
                  <th className="py-2 px-2.5">Downlink</th>
                  <th className="py-2 px-2.5">End-to-End Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {fireEvents.map((f) => {
                  const detMin = f.detectedAtMs ? Math.round((f.detectedAtMs - f.ignitedAtMs) / 60000) : 0;
                  const dlMin = f.downlinkedAtMs ? Math.round((f.downlinkedAtMs - f.ignitedAtMs) / 60000) : 0;
                  const alertMin = f.alertSentAtMs ? Math.round((f.alertSentAtMs - f.ignitedAtMs) / 60000) : 0;
                  return (
                    <tr key={f.id}>
                      <td className="py-1.5 px-2.5 text-[#F59E0B] font-semibold">{f.id}</td>
                      <td className="py-1.5 px-2.5 font-sans text-[#E6EDF6]">{f.region}</td>
                      <td className="py-1.5 px-2.5 text-[#3DD6F5]">{f.detectedBySatId}</td>
                      <td className="py-1.5 px-2.5 text-[#CBD5E1]">+{detMin} min</td>
                      <td className="py-1.5 px-2.5 text-[#CBD5E1]">+{dlMin} min ({f.stationId})</td>
                      <td className="py-1.5 px-2.5 text-[#22C55E] font-semibold">+{alertMin} min</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
