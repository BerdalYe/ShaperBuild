# Decisions

Where the specification leaves a gap, or where ShaperBuild works
differently on purpose, the choice is written down here.

## Languages

- English and Norwegian (bokmål). The language is chosen on the first
  start and changed in Settings; the window restarts and the open design
  stays as it was.
- Text in the code is English and is looked up when shown. Data in a
  design (history step names, undo labels) is stored in English, so a
  design looks right in either language. Names people type are never
  translated.
- Norwegian shows decimal commas. Typed numbers accept `12,5` and `12.5`.

## Numbers, expressions and variables

- Every number field takes an expression: `+ - * / ^ ( )`, units
  (`mm cm m in ft " '` and `deg rad °`), the functions from the spec with
  their aliases, `pi`, and variables.
- Plain numbers use the design's unit in length fields and degrees in angle
  fields. One unit at the very end of plain numbers applies to all of them
  (`10+5 mm` is 15 mm), as before.
- Trigonometry works in degrees, like every angle in the app:
  `sin(30)` is 0.5, `asin(0.5)` is 30°. `radians(x)` gives radians.
- Values carry their dimension: `area / length` is a length; a length
  plus an angle is an error; a length field refuses an area.
- Function arguments are separated with `,`, or with `;` when decimal
  commas are used (`max(1,5; 2)`).
- Imperial mixed numbers: `1 1/2"` and `1' 6"` work; the whole inches must
  be written (`0 1/2"`).
- Results are rounded to 1e-9 (the spec asks for 1e-8 tolerance).
- Variables belong to the design and are listed at the top of the History
  tab. Kinds: length, angle, number. Names follow the spec's rules and
  cannot be a unit or function name.
- A plain number typed for a length variable is stored with the unit
  (`20` becomes `20 mm`), so changing the design's unit later does not
  change the variable.
- Circular references are reported on the variables involved. A variable
  that something uses cannot be deleted; the message lists what uses it.
  Renaming a variable updates every formula that uses it.
- A value typed with a variable stays linked to it: tool values (kept in
  the history step), values changed in History, and sketch dimensions
  (shown with ƒ). When the variable changes, linked values are worked out
  again and the design is rebuilt. Changing the value another way (for
  example dragging the arrow) removes the link.

## Number fields

- Drag a field's name left or right to change the value (one step per
  6 pixels), or use − and +. A step is one unit of the design (1 mm, 1 in…),
  1° or 1; Shift makes it 10× bigger, Alt 10× smaller. Arrow keys do the
  same while typing.

## Keyboard shortcuts

- Two ready-made sets: **ShaperBuild** (the keys the app always had) and
  **Alternative (tablet CAD style)** (spec parts 4.1 and 4.2). Any key can
  be changed in
  Settings > Keyboard shortcuts, or as JSON. A key given to one action is
  taken away from the action that had it.
- Both sets: Ctrl+1–7 for the standard views, Ctrl+Shift+A clears the
  selection, Shift+letter adds sketch constraints (spec 4.2).
- Conflicts in the spec's key list are resolved like this: E and
  F stay Extrude and Fillet; the face and edge filters are Shift+F and
  Shift+G, B selects bodies only, and Tab cycles the filter. While dragging
  a selection box, B, F, E and A switch the filter.
  Ctrl+I is Intersect in that set (Import stays in the File menu), and
  Select Through is Ctrl+Shift+S (Save As stays in the File menu).
- Translate is N in the alternative set.
- The native menus show the ShaperBuild keys.
- A short tap on Space over a flat face looks straight at it (spec "zoom
  to face"); holding Space and dragging still orbits.

## Selection

- Filters: all items, bodies only, faces only, edges only (status bar,
  Settings, keys). With "bodies only" a click on a face selects its body.
- Box selection: left to right selects what is fully inside, right to left
  everything the box touches (dashed green box). Touching a body means a
  point of its surface is inside the box, or the box lies on the body.
  With "faces only" the box selects faces.
- Select Through and overlapping items share one list: every face under
  the pointer, nearest first (at most 16), from the right-click menu or the
  Select Through key.
- "Show in Items" in the right-click menu scrolls Items to the selection.

## Snapping and grid

- The menu next to the Snap button turns each kind on or off: endpoints,
  midpoints, centres, intersections, body corners, points on curves,
  alignment guides, the grid, and the hint text.
- Intersection snapping covers straight lines (the spec's "linear sketch
  elements"); the first 300 lines of the sketch plane are checked.
- The status bar shows the grid size. Clicking it locks the grid at that
  size; clicking again lets it follow the zoom.

## Sketching

- Fully defined curves are drawn green: the constraints leave none of
  their values free (including moving or turning the whole sketch, so lock
  a point or dimension to it). Other curves keep the normal sketch colour
  instead of turning blue, so sketches without constraints look as before.
  Sketches with more than 800 values are not checked.
- Rectangle has a third mode, **3 points**: one side, then the height. It
  is held together by perpendicular and parallel constraints, not
  horizontal and vertical ones, so it can stay turned.
- Splines can be shaped by **control points** (cubic B-spline with uniform
  knots; open ones start and end on their first and last points, closed
  ones are periodic). The geometry engine builds the exact same curve.
- **Symmetric**: two points and a line, or two lines (or two circles) and
  the mirror line selected last. Two lines pair up their ends the way that
  is closest already; two circles also get the same size.
- **Unlock** removes a point's lock. **Disconnect** removes the
  constraints that tie curves together at a point. Curves whose ends touch
  still count as joined, so hold **Alt** and drag the point to pull one
  curve's end away.
- **Sketch pattern** copies curves in a row, a grid (a second direction at
  right angles) or around a point (the sketch origin unless a point is
  clicked). The copies are ordinary curves; there is no pattern constraint
  keeping them related.

- **Round corner** works where two straight lines meet. The sharp corner
  stays as a construction point, so sizes measured to it still hold; a
  line's length becomes the distance between its old ends. Constraints
  that can no longer be true are removed.
- **Offset** treats lines and arcs that touch as one outline: corners meet
  again, and pieces that no longer have room disappear. The new curves are
  ordinary curves; they do not follow the old ones.

## Construction planes and axes

- Plane types: Offset (as before), Midplane (between two flat things;
  halves the angle when they are not parallel), 3 points, Across a curve
  (at a percentage of the curve's length), Through a line (at an angle) and
  Parallel at a point. Planes are not history steps; they stay where they
  were made.
- Axes are a new item: through two points, where two planes meet, through
  a round face (cylinders and cones; or a circular edge), along an edge or
  line, or standing on a face. Revolve, Circular pattern, Linear pattern
  (as a direction), Rotate around axis and the plane tool can use them.
  They are not history steps either.

## Transform

- **Translate** moves bodies from one picked point to another. **Rotate
  around axis** turns them about an edge, line, axis or round face (the
  angle stays editable in History). **Align** puts a face, edge or corner of
  a body onto another: flat faces end up touching and centred, round faces
  and circular edges end up on the same axis (keeping their position along
  it), straight edges end up along each other. Translate and Align become
  ordinary Move steps (editable X/Y/Z and angles).
- Linear patterns take up to three directions (a grid); the distance can
  be the gap between copies or the total. Circular patterns can keep the
  copies' direction instead of turning them.
- Scale has an **X, Y and Z** type that stretches each direction on its
  own. The geometry engine used here has no way to stretch solids unevenly
  (no binding for it), so this works on meshes only; solids get a message.
  Scale can also make a copy.
- Copies made by transforms are independent bodies (no linked copies).

## 3D tool options

- **Taper** leans an extrusion's side walls in (positive) or out
  (negative) by an angle; it uses the geometry engine's draft on the side
  faces. In both directions, each half narrows away from the sketch.
- **Start offset** begins the extrusion that far from the sketch.
- **Up to** a face or plane and **Through everything** are worked out
  when the extrusion is made and stored as a plain distance in History
  (they do not follow the face later). "Through everything" goes just past
  the far side of all visible bodies.
- **Helix**: Revolve with a *rise per turn* makes a helical sweep (springs,
  threads). It is built as a loft through turned and raised copies of the
  profile, 16 per turn, so it is a very close approximation, not an exact
  helix.
- **Keep the originals**: Union makes a new body and leaves the bodies it
  joined; Subtract and Intersect can keep the bodies they change, the
  tool bodies, or both.
- **Hole** uses the usual metric sizes: a medium fit for screws that slide
  through and the tap drill size for screws that bite. Sizes for heat-set
  inserts differ between makers: check the box they came in, and choose
  *Own size* if it says another.
- Chamfer with **two distances** measures the first along the face next to
  the edge that the geometry engine lists first.

## History

- **Roll back** turns off every step after the chosen one (they are kept,
  marked "rolled back"); new steps go in at the bar. Rolling back is saved
  with the design and can be undone.
- **Rename** changes only the name shown; the original step type is kept.
- **Merge history** replaces all steps with one fixed step holding the
  bodies as they are now. Sketches and variables can be kept or removed.
  Undo brings the steps back while the design is open.
- The filter button in the Steps heading shows only the steps that made or
  changed the selected items (or the isolated ones).

## Display and views

- Display modes: shaded, wireframe (edges only), zebra stripes (a
  reflection of horizontal stripes, to check how smoothly faces join).
  Hidden edges can be shown dashed in any mode. Visualization always shows
  shaded bodies.
- A curvature map (spec: curvature analysis) is not included yet.
- **Isolate** shows only the selected items; it is not saved and does not
  change the items' own Show/Hide state. Invert visibility does.
- **Saved views** keep the camera, perspective/orthographic and the section
  cut, and are saved in the design file.
- **Pinned measurements** stay on screen until cleared or another design is
  opened. They are not saved and do not follow the body if it changes.

## Not included yet (3D tools)

- **Offset Face** works on flat faces only, through push/pull (Extrude on a
  face). **Replace Face** and offsetting round faces are missing: the
  geometry engine build used here has no binding for per-face offsets.
- Fillet options other than the radius (chord width, setback corners, G2,
  profile, overflow) and Loft guide curves and tangency are not there.
- Extrude **From Plane** and an end offset are not there; Start offset is.

## Visualization

- 32 built-in materials. Metals and some others bring their own colour
  when picked. Roughness, opacity, see-through and refraction can be changed
  per body; Reset finish goes back to the material.
- Visualization is lit by a made-up photo studio (soft light boxes around
  the part, rendered once into an environment map) plus the sun with
  shadows, with neutral tone mapping so colours stay true. The light at the
  camera that Modeling uses is turned almost off, because it hides
  engraved and raised details.
- **Textures** are drawn by code when first used (wood, brushed metal,
  carbon fibre, concrete, marble, leather, fabric): they tile without seams,
  need no downloads and are tinted by the body's colour. A picture can be
  used as a texture as well (reduced to 1024 pixels and saved in the
  design). Textures are box-projected in millimetres, so they keep their
  size on any body, but they can show a seam where a curved face turns
  past 45°, and they stay put in space when a body is moved. GLB and USDZ
  exports include them.
- The light direction, sun height, brightness, ground shadow and the
  camera's field of view are app settings (they apply to every design).
  There is no HDRI choice, depth of field, aperture or blur, and no AI
  rendering.
- **Decals** are projected straight onto the body from where they were
  placed (no cylindrical projection). "Wrap round edges" projects deeper so
  the picture reaches round corners. Pictures are reduced to 1024 pixels
  and saved in the design. Decals stay where they were put: moving the body
  afterwards does not move them. They show in Visualization and are not
  included in exports.
- Screenshots: window size, double, Full HD, 4K or 8K, limited by what the
  graphics card can draw; optionally without the background.

## Drawings

- Drawings are made in a dialog and laid out automatically; they are not
  a separate editable sheet. The section view cuts through the middle of
  the bodies, seen from the front, and is hatched; the detail view enlarges
  a circle of any view (click the sheet to move it). Extra views use the
  largest standard scale that fits.
- Title block fields and notes are kept with the design; "Drawn by" is
  also remembered for new designs.
- Not included: dimensions other than the overall sizes, tolerances,
  centre lines, projected views by dragging, and DWG (DXF is offered).

## Files and versions

- GLB and USDZ are written in metres with Y up (the formats' convention),
  with each body's colour and finish. OBJ comes with a `.mtl` file of the
  same name. IGES, Parasolid, DWG and JT cannot be written: the geometry
  engine build used here has no translators for them.
- Versions are kept on this computer only (the last 30 per design, in the
  app's data folder). Restoring keeps the current file as a version too.
  There is no cloud sync, sharing or team spaces.
- SVG: circles, round arcs and ellipses stay what they are; other curves
  become splines through points on the curve. Text, pictures and shapes
  hidden with a style sheet are not read. DXF: blocks are placed as
  ordinary curves; texts, hatches and dimensions are skipped (and counted).
- "Move to the bin" uses the system's recycle bin, so it can be undone
  there. The open design cannot be binned.

## Start, home and learning

- The startup screen covers the window while the geometry engine loads and
  shows real progress (each engine reports when it is ready).
- The home screen has the main actions on the left; on the right, the next
  unfinished tutorial, recent designs (with when each file last changed;
  moved or deleted files are marked) and all tutorials.
- Tutorials check what you actually do (a change with the right name, a
  tool, a selection, an open dialog) rather than where you click, so they
  work with any way of doing the step; each step can be skipped. A
  finished tutorial is remembered on this computer.
- The Items list and the tools menu can be resized by dragging the edge of
  the view (180–520 and 150–460 pixels); the widths are app settings.
- New designs and exports go to Documents/ShaperBuild unless another
  folder is chosen in Settings; open and save dialogs start in the folder
  used last.

## Touch and pen

- One finger: orbit, or draw when a drawing tool is active; two fingers:
  pan and pinch zoom; tap: click; double tap: what a double-click does (the
  whole body, or show everything beside the design); long press: the menu;
  long press, then drag: box selection or dragging in the active tool. Tool
  handles (like the extrude arrow) are dragged straight away. A pen works
  like a mouse, so it draws.
- Three-finger undo/redo swipes are not supported; use the buttons.

## Tablets, phones and the web version

- One code base. The web version is the desktop app's `src/` as it is:
  `src/platform/web.js` stands in for the Electron shell (`window.native`),
  and buttons for things a browser can't do are not shown. There is still no
  bundler; `tools/build-web.mjs` only copies files, fixes three addresses
  and writes the list for offline use.
- Two layouts, chosen by the pointer and the window (`src/ui/layout.js`):
  tablet (tools on the right, as on a computer) and phone (under 640 px
  wide: tools at the bottom, a tool's settings in a sheet over them). The
  desktop app keeps its own layout, also on touch screens, unless
  *Settings → Layout* says otherwise.
- Texts for fingers ("tap", not "click") are made from the normal texts by
  rules, with a list for those that need more (`src/i18n/touch.js`), so
  there is one set of texts to translate.
- Designs are kept in IndexedDB. A browser may clear it when a device is
  short of room; the app asks it not to. At most 10 earlier versions are
  kept for each design, against more on a computer.
- Offline: a service worker keeps all files (about 29 MB, 9 MB to download)
  and serves only one version at a time. A newer version waits for
  *Restart to update*.
- Android: a small app of our own around the web version instead of
  Capacitor or a Trusted Web Activity. It works without a web address,
  keeps its files inside the APK, and needs no libraries, so Android's
  build tools are enough (no Gradle). Files go to Downloads/ShaperBuild or
  the share sheet.
- On iPhone and iPad the web version on the home screen is the way there:
  an app needs a paid Apple developer account.
- Left out on touch devices for now: the AI assistant (its keys are kept by
  the desktop shell), Google sign-in (it answers to a server on the
  computer), and opening a slicer directly.
