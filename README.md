# SAARTHI
### Team GRASSHOPPER · Road Safety Hackathon 2027

Could a truck react to a hidden hazard before a van immediately ahead starts braking? SAARTHI lets engineers compare that response against local sensing under the same starting conditions.

## Open the interactive lab

Extract the ZIP and open **SAARTHI.html** in a current desktop browser. All assets are included. The interface uses WebGL with a 2D fallback. The browser runs entirely offline. It exchanges packets through an in-memory delay queue.

1. Press Run. Vehicle A brakes at 2.4 s. Watch the amber-labelled vehicle C and pause at 2.5 s. Packets shows A's braking flag and the controller decision.
2. Select Local sensors. The rear truck observes only the vehicle directly in front in its lane. Compare the time of the first automatic request and the smallest longitudinal gap.
3. Use the sliders to disconnect A or set a 900 ms radio delay. Late packets expire. Try different vehicle types, gaps, braking limits and driver response. Changing a parameter reruns all three controllers.
4. Choose Unconnected truck, then Blocked escape route. The school van uses synthetic local tracks. The second test shows an unavoidable contact within the model's permitted manoeuvres.
5. Drag the playhead, select an event to rewind, switch camera views or export the full three-mode trace as CSV.

## Run the independent communication software

Node.js 20 or newer is required for the command-line software. Run these commands inside the extracted project. The agent, network bench and tests use only the Node standard library.

```sh
node bench.mjs
node --test
```

The bench launches three separate Node processes and binds UDP sockets on 127.0.0.1 ports 41001–41003. If busy, choose another starting port with `node bench.mjs 43001`. It feeds approximately four seconds of synthetic sensor observations from the school-van replay to the three agents. Each independently sends beacons, receives datagrams, and evaluates its decision. The bench verifies bidirectional receipt, an upstream alert from A at C and a braking request from C. The trace is open loop. The independent browser run integrates controller outputs back into virtual vehicle motion. OS scheduling can change bench timing.

### Supply your own lab telemetry

Start one process per lab vehicle. The first argument identifies the vehicle, the second is its listening port and remaining arguments are peer ports. For example, run the following in two terminals.

```sh
node src/agent.mjs A 41001 41002
node src/agent.mjs B 41002 41001
```

After the ready line, write one JSON line to each standard input per sample at approximately 10 Hz. Each process returns a decision and transmitted packet on standard output. A sample for A follows.

```json
{"self":{"id":"A","kind":"truck","x":50,"y":0,"v":12,"a":-3},"tracks":[{"id":"B","kind":"van","x":22,"y":0,"v":13,"a":0}],"driverBraking":true,"rightObserved":false}
```

For B, swap the two vehicle states and set driverBraking to false. The agent stamps local wall-clock time on arrival. Inputs must advance in time and share a straight-road frame. x measures front-bumper position along the road in metres, y is lateral position in metres increasing to the right, v is speed in m/s and a is acceleration in m/s². Supported types are truck, van, car and bike. Tracks are local observations. Set rightObserved only in controlled synthetic scenes with complete side coverage.

The controller is reusable in a Node application through `import { Controller, beacon } from './src/controller.mjs'`. Each Controller owns one vehicle's peer cache and intervention state. Use receive(packet, nowMs) for each packet and step({ms, self, tracks}) once per sample. The wire format is a custom JSON record with the state fields, protocol SAARTHI/1, ms and a braking flag. Unknown protocols, duplicate or stale timestamps, implausible state fields and self messages are rejected. A discrepancy between local and transmitted positions or speeds can suppress a transmitted track. Loopback transport assumes trusted processes. There is no radio, authentication, GNSS conversion or production V2X stack.

## How to interpret a run

- Driver only disables assistance. In the default case the trailing driver never responds. The middle driver reacts 1.1 s after sensing deceleration. The trailing-driver option enables a 1.4 s response to the immediate leader. These are scenario assumptions.
- Local sensors and SAARTHI share the same rule-based controller. The latter can incorporate fresh messages through the 120 m upstream hazard check. Peer reports expire after 450 ms. The warning window is 600 ms. Driver braking suppresses the automated request in this prototype.
- For a front threat, the controller estimates stopping positions using v²/(2a), considers vehicles ahead, and reserves 3 m plus a quarter-second of travel. The desired deceleration is capped by vehicle class and the selected braking factor. The virtual plant ramps braking at up to 1.6 m/s² per 100 ms step. The illustrative dry deceleration limits are 4.6 for trucks, 6 for vans, 6.4 for cars and 5 m/s² for motorcycles.
- The rear-threat experiment tests a straight adjacent lane with a 4 s constant-speed occupancy check and a scripted 2.5 s lateral transition. A silent transmitter alone never initiates an escape. The model assumes a clear path remains clear throughout the manoeuvre.
- The default three-vehicle front gap starts at 21 m or the selected initial gap, whichever is larger. The trailing gap uses the slider directly. The two-vehicle cases use the selected gap. In the rear-threat tests the van starts at 40% of the truck speed.
- First request is measured from replay start for the monitored vehicle. Minimum gap covers all vehicle pairs with lateral overlap. Contact uses axis-aligned footprints sampled every 100 ms. Replays end on first contact, at a stop, once the silent truck clears the van, or after 13 s. No contact refers only to this interval.
- Default school-van test at 56 km/h, 16 m trailing gap and 100 ms radio delay. The connected request occurs at 3.1 s with a minimum gap of 3.2 m. Local sensing requests at 3.8 s with a 0.8 m minimum gap. Both avoid contact. The unresponsive manual case records contact at 6.1 s. The preset with a blocked escape still records contact with assistance. These are synthetic comparisons. The Nadia incident inspired the arrangement. Actual collision speeds and distances were not measured here.

## Deployment boundary

The software is a research prototype for a computer or isolated engineering bench. It emits advisory JSON and virtual control requests. Only the browser's simulated vehicle accepts those actions. It includes no vehicle bus writes, ECU firmware, public-road radio integration, automated throttle or real steering and brake actuation. The model omits load shift, rollover, tyre forces, sensor error, oncoming traffic, changing lane occupancy and many road hazards. Real vehicle integration would require compatible sensing and control hardware, vehicle-specific engineering, independent safety testing and applicable approvals. Keep testing in the lab.

## Source and reproducibility

- src/controller.mjs contains state validation, communication logic, hazard evaluation and intervention requests.
- src/agent.mjs runs a single UDP vehicle process. bench.mjs orchestrates the network test.
- src/scenario.mjs contains the virtual plant, human responses, delayed network and scenario library.
- src/road.js, src/main.js, src/index.html and src/style.css implement the browser lab. Geometry is procedural. To rebuild, run `npm ci` and then `npm run build`. Only rebuilding requires the third-party dependencies.
- test/saarthi.test.mjs checks packet validity, driver response, timing, dynamic bounds and failure cases.
- Rendering uses Three.js. Fonts are Inter and IBM Plex Mono. esbuild creates the single-file demo. Bundled licenses are in licenses/. No external training dataset or trained model is used.

### Background sources

- [PTI reporting on the Nadia crash](https://theprint.in/india/truck-crushes-school-van-in-bengals-nadia-2-children-driver-dead/3134407/)
- [US DOT overview of connected vehicles](https://www.transportation.gov/research-and-technology/how-connected-vehicles-work)
- [NHTSA on driver assistance systems](https://www.nhtsa.gov/vehicle-safety/driver-assistance-technologies)
- [Nissan on sensing a second vehicle ahead](https://www2.nissan-global.com/EN/INNOVATION/TECHNOLOGY/ARCHIVE/PREDICTIVE/)
- [IIT Bombay NPTEL on sight distance](https://archive.nptel.ac.in/content/storage2/courses/105101087/13-Ltexhtml/p3/p.html)
- [Cooperative collision avoidance research, Wang et al.](https://journals.sagepub.com/doi/10.3141/2645-16)
