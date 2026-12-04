# Vigil: Fleet Health & Automation Console

*Build spec for an interview-winning demo app aimed at Muon Space's Operations and Automation Engineer role. Hand this whole document to a builder AI.*

## 0. Instructions to the builder AI

You are building a polished, realistic-feeling web app called **Vigil**: a mission-operations console for a *fictional* LEO satellite constellation, with an automation engine that detects anomalies, proposes corrective procedures, and executes them behind a human approval gate. It is a portfolio demo for a job applicant, so it must look like something an operations team would actually use, not a toy dashboard.

Rules that override everything else:

1. **Everything is simulated.** Never present data as real Muon Space telemetry. The fleet, stations and faults are fictional. Put a small, tasteful footer: "Simulated data. Independent portfolio project, not affiliated with Muon Space."
2. **Feel real over feature count.** A smaller set of modules with believable physics, UTC timestamps, mnemonics, alarm states and countdowns beats many shallow screens.
3. **Everything must work offline in the browser** (no backend required for the default build). Deterministic seeded simulation so the guided demo is repeatable.
4. **Build in the phases in Section 12** and make sure each phase runs before moving on.
5. Leave clearly marked placeholders (Section 13) for the applicant's personal content. Do not invent credentials or employers.

## 1. Why this demo

The posting asks for someone who can **design and implement automation for monitoring and maintaining the health and safety of satellites on orbit**, run procedures, troubleshoot anomalies, plan maneuvers and station-keeping, and do it for **simultaneous missions and a growing manifest with a small team of operators**. The qualifications emphasize Python (or Julia), operating or automating complex systems, and decision-making under pressure. Nice-to-haves: spacecraft/ground-station ops, subsystem knowledge (power, propulsion, comms, payload), ITU/FCC familiarity.

The demo therefore needs to prove four things in under two minutes:

- **Automation thinking:** operators-per-satellite goes down while safety goes up.
- **Domain fluency:** orbits, eclipses, passes, subsystems, safe mode, link budgets, delta-v.
- **Judgment:** a human-in-the-loop approval gate and constraint checking, not reckless autonomy.
- **Scale story:** a slider from 3 to 50 satellites that shows operator load with and without automation.

## 2. Research brief on Muon Space (use for realism and vocabulary)

Sources: Muon Space website (About, Missions, Managed Orbital Services, MuOS, MuDash pages), Space.com, Gizmodo, SatNews, Aviation Week, Microsoft Azure blog, Google Patents. Treat figures as press-reported and approximate.

**Company.** Founded 2021, Mountain View, CA, with a 130,000 sq ft production facility in San Jose. Raised a $146M Series B in June 2025. The site reports 11 spacecraft launched and capacity for 500+ satellites a year. It is vertically integrated: buses, payloads, propulsion (it acquired Starlight Engines), software, launch coordination and operations, under what it calls the **Halo** platform. Offering: "managed orbital services", meaning Muon launches, operates and maintains the constellation for the customer.

**Missions and platforms.**

- **FireSat** (for the Earth Fire Alliance, a nonprofit backed by Google.org, EDF, the Moore Foundation and Minderoo): a protoflight launched March 2025 on SpaceX Transporter-13, and the first three operational satellites were reported launched in July 2026. Six-band multispectral IR (visible through long-wave IR), roughly 600 km altitude, \~1,500 km swath, detects fires on the order of 5 m². Goal of about 50 satellites by 2030, with global revisit around every 20 minutes at full build, and faster for fire-prone regions.
- **Vindlér 2.0** (SNC): three satellites flying in formation with inter-satellite links for RF geolocation (launched March 2026).
- **Hubble Network**: direct-to-satellite Bluetooth on the MuSat XL platform (launching 2027).
- **FireSat-SBEM** (US Space Force): three satellites, theater weather and wildfire detection.
- Other: Hydrosat thermal IR hosted payload; MuSat-1 (2023) used a cloud ground-station provider and made contact within about six minutes of deployment.
- New platforms: MuSat XL (500 kg class) and, as reported, Condor-Ultra (high-power platform for large constellations). Condor carries Starlink laser terminals for near-continuous connectivity, which shifts ops from discrete contact windows toward always-on links.
- Reported manifest: roughly 20 satellites over about 20 months, with teams scaling to match.

**Operations software (what the role touches).**

- **MuOS**: software-defined network tying space, ground and cloud through common APIs, abstracting multiple ground-station networks.
- **MuDash**: mission timeline management and visualization; ground-station and space-segment scheduling; command and telemetry processing; **constraint-checking of command sequences before upload**; **automated on-call escalation**; customer tasking via API/portal.
- **MuSim**: digital-twin operations optimization.
- **Mission Control UI**: fleet list, timeline and location view (map with satellite tracks). Multi-terminal setups for greater than 99% uptime.
- **Data platform**: every file checksum-verified from satellite to ground to cloud.
- Public patents describe a **workflow orchestrator** that detects satellite anomalies, an **activity queue** with automated prioritization of satellite activities, and a virtualized fleet-operations ground segment, in contrast with traditional one-operator-per-satellite control.

**Design takeaway.** Vigil should echo these ideas in its own words and visuals: fleet list + timeline + map, constraint checking before upload, automated escalation, activity prioritization, a digital-twin dry run before execution, checksum-verified downlinks. This shows research without copying anything.

## 3. Concept and positioning

- **Name:** Vigil. **Tagline:** "Fewer pages. Safer orbits." (Alternate: "Operate the fleet, not the pager.")
- **Fictional fleet:** the **Kestrel** constellation, 12 satellites in 3 sun-synchronous planes (\~600 km, \~97.8° inclination), named KESTREL-01 to KESTREL-12, plus a 3-satellite formation mission, **TALON** (T-01 to T-03), to echo multi-mission ops. Roles: IR Earth-observation (wildfire-style detection) and an RF payload. The scaler can grow the fleet to 50.
- **Ground segment:** 6 fictional stations at real-world-plausible high-latitude and mid-latitude sites (for example Fairbanks, Svalbard, Punta Arenas, Hawaii, Perth, Tromsø-class). Each has a status (up, degraded, maintenance) and an antenna count of 1 or 2.
- **Persona:** the viewer is the on-duty **Operations & Automation Engineer**. A 3-state operator switch (Observe / Approve / Autonomous-Low-Risk) controls how much the automation may do.

### Alternate concepts considered (and why Vigil won)

| Concept | Pitch | Verdict |
| --- | --- | --- |
| **Vigil (chosen)** | Fleet health console + automation engine + scaler | Hits every responsibility in the posting in one coherent product |
| Pass Planner Pro | Pure contact-scheduling optimizer with a Gantt and solver | Great depth, but narrow; folded in as Module C |
| Orbit Sandbox | Interactive maneuver and conjunction explainer | Visually fun, but weak on automation; folded in as Module E |
| Runbook Studio | Visual no-code builder for anomaly procedures | Strong automation story; folded in as the runbook editor in Module D |

## 4. Experience: layout and modules

**Global shell (always visible).** Dark mission-control UI. Top bar: Vigil logo, **UTC clock** (HH:MM:SS, ticking at sim speed), sim-speed control (1x, 10x, 60x, 600x, pause), a master alarm summary (counts of NOMINAL / CAUTION / WARNING / SAFE MODE), operator-mode switch, and a "Scenario" menu. Left rail: module navigation. Bottom drawer: **Event log** (CCSDS-style timestamps, severity color, source, message) with filters.

### Module A: Fleet Overview (landing page)

- 3D rotating globe (or 2D equirectangular map toggle) showing all satellites, their ground tracks (past 20 min solid, next 90 min dashed), day/night terminator, and ground stations with visibility cones.
- **Fleet list** (left panel): satellite name, plane, mode (Nominal Ops / Safe Mode / Maneuver / Commissioning), health score 0-100, next AOS countdown, last contact age. Click to open Satellite Detail.
- **Timeline** (bottom): horizontal swimlane of passes, maneuvers, payload tasking and eclipses across the next 24 h, with a "now" cursor.
- KPI strip: fleet availability %, active anomalies, passes next 6 h, data downlinked today (GB), automation actions today, operator-minutes saved today.

### Module B: Satellite Detail and Health

- Subsystem tiles with live sparklines and limit bands (yellow/red): **Power** (bus voltage, battery state of charge, solar array current, eclipse flag), **Thermal** (battery, bus, IR detector, cooler), **ADCS** (pointing error, reaction wheel RPM x4, star tracker status, magnetorquer duty), **Propulsion** (tank pressure, propellant mass remaining, thruster status), **Comms** (RSSI/SNR, link margin, uplink/downlink lock, BER), **Payload** (IR detector temperature, cooler power, frames captured, queue depth), **C&DH** (CPU load, memory, reset counter, SEU counter).
- **Mnemonic table** with real-sounding names (e.g. `EPS_BATT_SOC`, `ADCS_RW2_RPM`, `PROP_TANK_P`, `COM_LINK_MARGIN`, `PL_DET_TEMP`), raw value, engineering units, limits, and a status chip.
- A **digital-twin toggle** that overlays predicted values (dashed) over measured values, so residuals are visible. Anomaly detection fires on residuals.

### Module C: Contact Scheduler (pass planning)

- Compute pass windows (AOS, LOS, max elevation, duration) for every satellite-station pair over 24-48 h using SGP4.
- Gantt per station showing planned contacts, conflicts (two satellites for one antenna) in red, and maintenance windows in hatch.
- **Auto-schedule button:** a prioritization algorithm assigns passes by value = (data backlog x priority weight + health-check urgency + customer SLA) / (setup and slew cost), with constraints (antenna count, min elevation 10°, no overlap, power budget). Show the score breakdown on hover and a before/after comparison (conflicts resolved, GB downlinked, average data latency).
- **Ground-station outage scenario:** take Svalbard offline and watch the scheduler re-plan within seconds, with a diff view of what moved.

### Module D: Anomaly Center and Runbook Automation (the star)

- **Anomaly queue** with severity, affected satellite, detection method (limit violation, EWMA/CUSUM residual, rule combination, loss of contact), first-seen time, confidence, and suggested runbook.
- **Triage view** for one anomaly: timeline of correlated mnemonics, a probable-cause ranking (for example 62% reaction-wheel friction rise, 25% star-tracker occlusion, 13% sensor fault) built from rule weights, and "what changed" diff against the twin.
- **Runbook panel:** an ordered procedure with steps, each showing preconditions, the command(s), expected telemetry response, timeout and rollback. Steps animate through states: Pending, Constraint-check, Awaiting approval, Executing, Verifying, Done/Failed.
- **Constraint checker:** before any command sequence is "uploaded," run checks and show a pass/fail checklist (for example: next contact exists to confirm, battery SoC above threshold after eclipse, no conflicting maneuver, antenna not in sun keep-out, command count within pass duration). Failed constraint blocks upload and explains why.
- **Approval gate:** in Approve mode, the engineer clicks Approve/Reject/Edit. In Autonomous-Low-Risk mode only steps tagged low-risk execute without approval (for example, re-sending a telemetry request, switching to a redundant sensor). Anything touching propulsion or safe-mode exit always requires a human.
- **Automated on-call escalation:** if a WARNING is unacknowledged for N sim-minutes, escalate (page primary, then secondary, then manager) with a simulated phone/Slack card preview. Show an escalation timeline.
- **Runbook editor:** a YAML editor (syntax-highlighted) with live validation that shows the same runbook as a flow diagram. Include 5 prebuilt runbooks (Section 7).

### Module E: Maneuver Planner

- Select a satellite and a goal: **station-keeping** (restore altitude after drag decay), **phasing** (adjust along-track spacing within a plane), or **collision-avoidance** (respond to a conjunction alert).
- Show: current vs target orbit, required delta-v (m/s), burn duration given thruster thrust and spacecraft mass, propellant used and remaining, resulting ground-track shift, and a recommended burn window tied to a contact (burn only when a pass exists to confirm).
- A **conjunction screening** card: simulated close approach with time of closest approach, miss distance, a simplified probability of collision, and recommendation (maneuver / monitor), with a threshold slider.
- A **propellant budget bar** showing remaining margin and projected lifetime in years at current station-keeping cadence.

### Module F: Constellation Coverage and Mission Value

- Revisit-time heatmap on a world map (mean time between observations) that updates as satellites are added or fail, using a \~1,500 km swath assumption.
- **Wildfire detection replay:** a button that drops simulated ignition events and shows detection latency (ignition to first overpass to downlink to alert) across the fleet. This ties ops health directly to mission outcomes and echoes the FireSat story without claiming real results.
- Metric cards: global mean revisit, fire-prone-region revisit, detection latency median and p95.

### Module G: Manifest Scaler (the closer)

- A slider from 3 to 50 satellites and a toggle for **Manual ops** vs **With Vigil automation**.
- Show a live chart of: alerts per day, operator-hours per day required, satellites per operator, and mean time to acknowledge. The manual line grows roughly linearly with fleet size while the automated line flattens. Include the assumptions in a collapsible panel so it reads as an honest model, not marketing.
- Headline callout, for example: "At 36 satellites: 4.1 operators manual, 1.3 with automation." Compute from the model, do not hardcode.

### Module H: Compliance and Handoff

- **Regulatory board:** per-satellite checklist items such as licensed downlink frequencies and EIRP margin (ITU/FCC style), orbital-debris disposal plan status (post-mission disposal timeline), and anomaly-reporting obligations. Mark items Green/Amber with due dates. Keep the language illustrative, with a note that it is a demonstration.
- **Shift handoff report:** one click generates a clean, printable summary (open anomalies, actions taken, pending approvals, upcoming maneuvers, next 12 h of critical passes). Offer "Copy as Markdown" and "Print / Save as PDF" (use print styles).

### Ops Assistant (floating panel)

A command-palette style assistant (Ctrl/Cmd+K) with a deterministic intent parser: "status of KESTREL-04", "why did KESTREL-07 enter safe mode", "next passes over Svalbard", "plan a station-keeping burn for 09", "summarize the shift". Responses cite the mnemonics and timestamps they used. Optional: an LLM mode behind a settings flag (user supplies their own key); default is fully offline.

## 5. Simulation model

Seed everything (PRNG with a fixed seed) so scenarios replay identically.

**Orbits.** Generate TLE-style elements for each plane (SSO: altitude \~600 km, inclination \~97.8°, RAAN spaced evenly, slightly different local times; satellites spaced along-track within a plane). Propagate with SGP4 (satellite.js). Compute eclipse from geometry (cylindrical Earth shadow) and sun position (low-precision solar ephemeris is fine).

**Power.** Battery SoC integrates charge from solar array (zero in eclipse, scaled by sun angle) minus bus load (modes have different loads; payload on adds load; downlink adds a transmitter load). Typical LEO eclipse is roughly 30-35 minutes of a \~96-minute orbit. Battery degradation fault reduces capacity over time.

**Thermal.** First-order lumped model per node: heating from sun, load dissipation, and radiative loss, with a lag. The IR detector node is held by a cooler; cooler fault drives detector temperature up and degrades payload data quality.

**ADCS.** Reaction wheels with RPM drifting under disturbance torque; wheel friction fault increases motor current and causes RPM noise; momentum desaturation via magnetorquers is a runbook action. Star-tracker blinding near sun or Moon keep-out produces dropouts and degraded pointing.

**Propulsion.** Tank pressure and propellant mass; each burn uses the rocket equation. Atmospheric drag lowers altitude by a small amount per day (higher with solar activity), triggering station-keeping advisories at a threshold.

**Comms.** Link margin from elevation, range, and rain/outage noise. Margin below threshold raises caution. Downlink volume per pass = rate x usable duration x (1 - loss).

**Payload.** Frame capture queue, onboard storage fill, and a checksum-verified downlink stage (a failed checksum triggers a retransmit event in the log).

### Fault catalog (injectable from the Scenario menu, plus a "Surprise me" random mode)

| Fault | Signature | Expected automation |
| --- | --- | --- |
| Reaction wheel friction rise | RW2 current up, RPM jitter, pointing error creeping | Flag trend early via residual; propose wheel-speed rebalance and desaturation; escalate if unresolved |
| Battery capacity fade / eclipse overdischarge | SoC minimum falling each orbit | Shed non-critical loads in eclipse; reschedule payload tasks |
| Star tracker dropout | Attitude solution lost near sun/Moon keep-out | Switch to redundant tracker or gyro-propagation; verify on next pass |
| Single-event upset leading to safe mode | Reset counter increments, mode flips to SAFE | Guided recovery runbook with strict human approval gate |
| IR cooler degradation | Detector temp rising, noise up | Reduce duty cycle, retask, open ticket |
| Ground station outage | Station goes offline | Re-plan contacts, prioritize at-risk satellites |
| Conjunction alert | Close-approach warning with probability above threshold | Plan avoidance burn tied to a pass; propellant check |
| Downlink checksum failure | Mismatch on a file | Automatic retransmit on next pass; flag if repeated |

## 6. Automation engine

The engine is a small, readable, well-structured module the applicant can show off in a "View automation source" panel (syntax-highlighted).

**Pipeline:** `ingest telemetry -> evaluate limits -> residual vs twin -> correlate -> classify -> select runbook -> constraint check -> approval gate -> execute -> verify -> close or escalate`.

**Detectors:** static yellow/red limits; EWMA and CUSUM on residuals for slow drifts; simple rule combinations (for example, high RW current AND rising pointing error AND no star-tracker fault implies wheel issue); loss-of-contact timers.

Show this Python reference implementation in the source panel (the app itself may implement it in JavaScript, but the panel should present the Python version as the readable "design doc"). Keep the two behaviorally equivalent.

```python
from dataclasses import dataclass

@dataclass
class Ewma:
    alpha: float = 0.2
    mean: float | None = None
    var: float = 0.0

    def update(self, x: float) -> float:
        """Return z-score of x against the running mean/variance."""
        if self.mean is None:
            self.mean = x
            return 0.0
        diff = x - self.mean
        self.mean += self.alpha * diff
        self.var = (1 - self.alpha) * (self.var + self.alpha * diff * diff)
        return diff / (self.var ** 0.5 + 1e-9)

def classify(window: dict) -> list[tuple[str, float]]:
    """Rank probable causes from correlated mnemonics."""
    scores = {"rw_friction": 0.0, "star_tracker": 0.0, "sensor_fault": 0.0}
    if window["ADCS_RW2_CURRENT_z"] > 3: scores["rw_friction"] += 0.5
    if window["ADCS_POINT_ERR_trend"] > 0: scores["rw_friction"] += 0.2
    if window["ADCS_ST_STATUS"] != "OK": scores["star_tracker"] += 0.6
    total = sum(scores.values()) or 1.0
    return sorted(((k, v / total) for k, v in scores.items()), key=lambda kv: -kv[1])
```

### Runbook format (editable in the app)

```yaml
id: RB-ADCS-004
title: Reaction wheel friction trend response
trigger:
  any:
    - residual: ADCS_RW2_CURRENT
      method: ewma
      z_gt: 3.0
      for_minutes: 10
risk: medium
requires_approval: true
steps:
  - id: s1
    action: request_telemetry
    args: {group: ADCS_DETAIL, rate_hz: 1}
    risk: low
  - id: s2
    action: rebalance_wheel_speeds
    args: {target_rpm_spread: 200}
    constraints: [next_contact_exists, not_in_eclipse_entry, no_active_maneuver]
    verify: {mnemonic: ADCS_POINT_ERR, lt: 0.05, within_minutes: 15}
    on_fail: escalate
  - id: s3
    action: schedule_momentum_dump
    args: {actuator: magnetorquer}
    constraints: [battery_soc_gt_60]
  - id: s4
    action: open_ticket
    args: {severity: S3, owner: adcs-team}
```

Prebuilt runbooks (5): RB-ADCS-004 (wheel friction), RB-EPS-002 (eclipse overdischarge load shed), RB-ADCS-007 (star tracker dropout), RB-FDIR-001 (safe-mode recovery, always human-gated), RB-COM-003 (station outage re-plan).

**Metrics the engine must record** (these feed the KPI strip and the Scaler): detection-to-acknowledge time, time-to-resolution, % anomalies auto-triaged, % steps auto-executed, operator-minutes saved (estimated from a per-runbook manual-time table that is shown, not hidden).

## 7. Visual design and realism details

- **Look:** dark navy-black surface (#0B0F17), panel surface (#121826), hairline borders, one cool accent (cyan, #3DD6F5) and standard status colors (green nominal, amber caution, red warning, violet for safe mode). Avoid purple-gradient AI-dashboard clichés; aim for restrained, dense, legible.
- **Type:** a clean sans (Inter) for UI, a monospace (JetBrains Mono) for all telemetry, timestamps and mnemonics. Tabular numerals so values do not jitter.
- **Motion:** purposeful only: smooth satellite motion, subtle pulse on new alarms, step-state transitions in runbooks. No decorative animation.
- **Realism cues:** UTC everywhere; DOY (day-of-year) timestamps in the log; pass IDs (for example `K04-FBK-0412`); AOS/LOS countdown chips; mission elapsed time; mode names (SUN-ACQ, NOMINAL, SAFE, MANEUVER); command mnemonics in monospace; an audible-style (visual only) alarm bar; keyboard shortcuts (Space pause, J/K next anomaly, A approve).
- **States:** include loading skeletons, empty states, and a first-run 5-step guided tour with a "Skip" and "Replay tour" button.
- **Responsive:** primary target is a laptop (1440x900) and large phone landscape; on narrow screens collapse to a stacked single-column with tabs.
- **Accessibility:** do not rely on color alone for status (add icon and text), WCAG AA contrast, visible focus, reduced-motion support.

## 8. Tech stack and architecture

**Default build target:** a single self-contained HTML file (inline CSS and JS) that can be hosted as a static page.

- Libraries (pinned versions, loadable as plain script tags from cdnjs or jsDelivr): `satellite.js` (SGP4), `globe.gl` or `three.js` for the globe (provide a 2D canvas map fallback), `d3` for timelines and charts, optionally `js-yaml` for runbooks and `highlight.js` for code panels. Inline everything else.
- Put heavy computation (24-48 h pass prediction, scheduler) in a Web Worker or chunk it with `requestIdleCallback` so the UI stays smooth at 600x speed.
- State: one plain store (simulation clock, satellites, stations, anomalies, runbook runs, event log) with a deterministic tick function `tick(simTime)`.
- Persist only per-viewer conveniences (for example operator mode and last scenario) with guarded localStorage; the page must work if storage is unavailable.

**Optional "Python edition" (if the builder is asked for it):** Streamlit or FastAPI + a small frontend, with the automation engine in real Python (`engine/detect.py`, `engine/runbooks.py`, `engine/scheduler.py`) and `pytest` tests. The job calls for Python, so a repository link with clean, tested Python is a strong companion artifact. The static version should still present the Python reference code in its source panel.

**Suggested file structure (if multi-file):**

```
vigil/
  index.html
  src/sim/orbits.js        # SGP4 wrappers, eclipse, passes
  src/sim/subsystems.js    # power, thermal, adcs, prop, comms, payload
  src/sim/faults.js        # injectable fault catalog
  src/engine/detect.js     # limits, EWMA, CUSUM, rules
  src/engine/runbooks.js   # parser, constraint checker, executor
  src/engine/scheduler.js  # contact planning and re-plan
  src/ui/...               # modules A-H
  data/fleet.json, stations.json, runbooks/*.yaml
```

## 9. Data model (minimum)

```json
{
  "satellite": {
    "id": "KESTREL-04", "plane": 2, "mission": "kestrel-ir",
    "mode": "NOMINAL", "health": 94,
    "tle": ["line1", "line2"],
    "mass_kg": 120, "thruster_n": 0.5, "isp_s": 220, "propellant_kg": 3.2,
    "telemetry": {"EPS_BATT_SOC": 78.4, "ADCS_RW2_RPM": 2410, "PL_DET_TEMP": 83.1}
  },
  "station": {"id": "FBK", "name": "Fairbanks", "lat": 64.8, "lon": -147.7, "antennas": 2, "status": "UP", "min_el_deg": 10},
  "pass": {"id": "K04-FBK-0412", "sat": "KESTREL-04", "station": "FBK", "aos": "2026-12-03T14:07:11Z", "los": "2026-12-03T14:17:52Z", "max_el": 47.2},
  "anomaly": {"id": "AN-0031", "sat": "KESTREL-07", "severity": "WARNING", "method": "ewma", "first_seen": "...", "causes": [["rw_friction", 0.62]], "runbook": "RB-ADCS-004", "state": "AWAITING_APPROVAL"},
  "runbook_run": {"id": "RR-0108", "runbook": "RB-ADCS-004", "steps": [{"id": "s1", "state": "DONE"}]}
}
```

## 10. Guided demo script (about 90 seconds, built in as the "Scenario: Rough Shift")

1. **0:00** Open on Fleet Overview at 60x. Narration card: "12 Kestrel + 3 Talon satellites, 6 ground stations, one on-duty engineer."
2. **0:15** KESTREL-07 shows a slow reaction-wheel drift. Detection fires from the twin residual *before* any red limit, with a probable-cause ranking.
3. **0:30** Open the runbook. Constraint checker passes 4 of 5 and **blocks** step 2 (no confirming contact for 40 min). Show the explanation, then the automation reschedules the step to the next pass.
4. **0:45** Approve the step. It executes, verifies against the telemetry response, and closes the anomaly with a measured time-to-resolve.
5. **0:55** Simultaneously, Svalbard goes offline. The scheduler re-plans, showing a diff and the at-risk satellites prioritized.
6. **1:10** Jump to the Manifest Scaler: drag from 12 to 36 satellites; manual operator-hours climb while automated stays flat. Show the assumptions panel.
7. **1:25** Generate the shift handoff report. End on a clean printable page and the "About the builder" card.

**Wow moments to protect:** the constraint checker blocking a command and explaining why; the twin-residual early detection; the scheduler re-plan diff; the scaler curve; the handoff report.

## 11. Quality bar and acceptance criteria

- Runs from a cold load in under 3 seconds on a laptop, 60 fps globe at 60x (degrade gracefully at 600x).
- Zero console errors; no external requests except allowed script hosts and fonts.
- Deterministic: same seed plus scenario produces identical anomalies and log timestamps.
- Every module is reachable from the left rail and from the Ctrl/Cmd+K palette.
- Every automated action appears in the event log with who/what/why and its constraint results.
- The automation source panel shows real, working logic, not decorative code.
- Numbers on the Scaler and KPI strip are computed from the model, with assumptions visible.
- Printing the handoff report yields a clean one-page document.

## 12. Build phases (verify each before continuing)

1. **Foundation:** shell, theme, clock/sim speed, store, seeded PRNG, event log, fleet JSON.
2. **Orbits and map:** SGP4 propagation, ground tracks, terminator, stations, pass prediction, fleet list.
3. **Telemetry:** subsystem models, Satellite Detail, sparklines, limit bands, mnemonic table, twin overlay.
4. **Detection and runbooks:** detectors, fault injection, anomaly queue, runbook executor, constraint checker, approval gate, escalation.
5. **Scheduler:** Gantt, conflicts, auto-schedule, outage re-plan with diff.
6. **Maneuvers and coverage:** delta-v planner, conjunction card, revisit heatmap, fire-detection replay.
7. **Scaler, compliance, handoff:** model, charts, checklist, printable report.
8. **Polish:** guided tour, Ops Assistant palette, accessibility pass, performance pass, empty/loading states, About panel.

## 13. Applicant placeholders (fill these before publishing)

The applicant is James G. Real (Folsom, CA): craft-brewery operations (brewer through cellar supervisor, large-scale production, scheduling and automation tools), earlier enterprise software account management and campaign roles, and a Bachelor of Mechanical Engineering (2009). He has a portfolio site of tools built during his career. The About card should connect that background to the role honestly. He has no listed spacecraft-operations experience, so the demo itself carries the domain credibility, and the bridge should be framed as transferable process-operations skill, not as spacecraft experience.

- **About the builder** (short card on the final screen): `[HEADLINE: one line, e.g. "I automate complex production systems; this is what that looks like at orbital scale."]`
- **Analogy strip** (3 pairs, to be confirmed by James for accuracy against his real work): `[tank/process monitoring and alarm limits <-> subsystem health limits]`, `[cellar and packaging scheduling <-> pass and activity scheduling]`, `[SOPs and changeover checklists <-> runbooks and constraint checks]`.
- **Engineering angle:** `[one line tying his mechanical engineering degree to the propulsion, thermal and delta-v modules]`.
- **Python/automation proof:** `[1-3 real examples of scripts, tools or dashboards he has built, with links to his portfolio site]`.
- **Call to action:** `[e.g. "Happy to walk through the automation engine live."]`

## 14. Guardrails

- Do not claim real Muon systems, data, performance or partnerships. Use Muon-adjacent *concepts* (fleet list, timeline, constraint checking, escalation, twin) in original form and wording.
- Do not reproduce any proprietary UI, logos or trade dress. Do not use Muon's logo or brand colors.
- Label every number that is an assumption. Simplifications (cylindrical shadow, simplified collision probability, low-fidelity ephemeris) should be listed in an "Model notes" drawer.
- Keep the tone confident and specific, not salesy. The demo should invite the question "how does it decide that?" and have an answer one click away.
