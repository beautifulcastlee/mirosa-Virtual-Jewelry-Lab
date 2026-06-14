# Hand Tracking Stabilization & Customization Customizer Design Documentation

This document logs the design decisions, assumptions, and detailed technical specifications for the hand tracking stability and customization improvements in the Mirosa Virtual Jewelry Lab.

---

## 1. Understanding Summary
* **Problem**: 
  - Coordinate jitter when hands are held still.
  - Position jumps when grabbing objects due to coordinate source shifts.
  - Loss of hand tracking near screen edges (especially at the bottom floor where beads are piled).
  - Fixed slot count (40) preventing dynamic customization.
  - Lack of way to copy existing beads when the floor supply runs low.
* **Core Goal**: Create a high-stability, highly responsive hand gesture control system with dynamic slot adjustments and bead cloning capabilities.
* **Success Criteria**: 
  - Smooth cursor movement at rest (zero visible shaking) via One Euro Filter.
  - Pinch gesture (thumb-index) mapping with zero transition jumps.
  - Upper-half camera active zone mapping to reach the floor without hand leaving webcam range.
  - Slider to change slot count (20 to 40) dynamically resizing and moving existing slots/beads.
  - Double-click to clone beads combined with drag-to-unsnap threshold to avoid accidental removals.

---

## 2. Assumptions
* **Camera Placement**: Standard front-facing webcam above or below the screen.
* **Lighting Constraints**: Ambient indoor light. The system handles low-light noise via temporal filtering.
* **Latency**: One Euro Filter introduces less than 2-3 frames of dynamic lag under slow movements, keeping the interactive feeling responsive.

---

## 3. Decision Log

| Decision | Alternatives Considered | Chosen Solution | Rationale |
| :--- | :--- | :--- | :--- |
| **Control Gesture** | Fist Gesture (folding fingers) | **Pinch Gesture (Thumb & Index)** | Pinching is more natural for picking up beads and maintains index-thumb tips in proximity, eliminating fingertip-to-palm curling offsets. |
| **Filter Algorithm** | Simple Lerp (Moving Average) | **One Euro Filter** | A dynamic filter adjusts filter strength based on speed, providing maximum stabilization at rest and minimum lag when moving. |
| **Mapping Strategy** | 1:1 Normalized WebCam Mapping | **Active Sub-region mapping (Sensitivity Zone)** | Restricting the tracking active box to the center 60% of camera coordinates allows full-screen reach with comfortable wrist movements. |
| **Active Vertical Range** | Upper-half mapping (`0.22` - `0.72`) | **Aggressive upper-half (`0.15` - `0.55`)** | The hand never has to go below the center of the camera frame to reach the bottom of the screen. |
| **Slot Adjustment** | Slider with complete reset | **Slider with real-time scaling and relocation** | Providing smooth transitions when sliding the slot count feels premium. Excess beads fall physically. |
| **Bead Duplication** | Simple double click on necklace | **Drag-to-Unsnap (15px threshold) + Double Click to Clone** | Prevents single clicks from instantly detaching beads, allowing double-clicking to be registered and clone the bead. |

---

## 4. Technical Design Details

### A. Active Mapping Area Formulas
Given normalized camera coordinates $x_{cam}, y_{cam} \in [0, 1]$:
1. Define boundaries: 
   - $X_{min} = 0.25, X_{max} = 0.75$ (Horizontal center 50%)
   - $Y_{min} = 0.15, Y_{max} = 0.55$ (Vertical upper-half center 40%)
2. Scale coordinates:
   $$x_{mapped} = \frac{x_{cam} - X_{min}}{X_{max} - X_{min}}$$
   $$y_{mapped} = \frac{y_{cam} - Y_{min}}{Y_{max} - Y_{min}}$$
3. Clamp and map:
   $$x_{screen} = (1 - \max(0, \min(1, x_{mapped}))) \times W_{screen}$$
   $$y_{screen} = \max(0, \min(1, y_{mapped})) \times H_{screen}$$

### B. Pinch Detection with Hysteresis
To prevent rapid toggling (fluttering) of the pinch state when the fingers are exactly at the transition limit:
* Trigger pinch on: $distance(Thumb, Index) < 0.038$
* Release pinch on: $distance(Thumb, Index) > 0.055$
This $0.017$ dead-zone ensures stable grabbing/dragging.

### C. Dynamic Sizing Formula
Let $N$ be the slot count (ranging from 20 to 40).
* Base Radius $R_{base} = 8\text{px}$ (when $N = 30$).
* Scale factor $S = 30 / N$.
* Slot visual radius: $R_{visual} = 10\text{px} \times S$.
* Snapped beads scale is also multiplied by $S$.

### D. Drag-to-Unsnap & Cloning
* On pointer down / pinch start, if target is a snapped bead, set `activeSnappedBead = slot` but **do not detach it**.
* On pointer move, if distance from slot center $> 15\text{px}$, convert the snapped bead to a physical Matter.js body, remove it from the slot, and attach it to the pointer.
* On double-click (detected by `< 300ms` click intervals), clone the bead data, create a new physical body of the same properties, and spawn it in the physics world with a gentle vertical bounce.
