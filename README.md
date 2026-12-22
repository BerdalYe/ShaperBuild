<p align="center">
  <img src="build/icon.png" width="96" alt="ShaperBuild icon">
</p>

<h1 align="center">ShaperBuild</h1>

<p align="center">
  <b>Free, open-source 3D CAD for Windows, macOS, Linux, tablets and phones.</b><br>
  Sketch, model precise parts, and get them ready for 3D printing — with an AI assistant that builds alongside you.
</p>

<p align="center">
  <a href="https://github.com/BerdalYe/ShaperBuild/releases/latest"><img alt="Latest version" src="https://img.shields.io/github/v/release/BerdalYe/ShaperBuild?label=download&color=3d8bff"></a>
  <a href="https://github.com/BerdalYe/ShaperBuild/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/BerdalYe/ShaperBuild/total?color=3d8bff"></a>
  <a href="https://github.com/BerdalYe/ShaperBuild/actions/workflows/build.yml"><img alt="Build" src="https://github.com/BerdalYe/ShaperBuild/actions/workflows/build.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Licence: GPL-3.0" src="https://img.shields.io/github/license/BerdalYe/ShaperBuild?color=3d8bff"></a>
</p>

![ShaperBuild with a mug design: the History list on the left, the tools on the right](docs/screenshot.jpg)

## Highlights

- **Real CAD:** sketches with constraints and exact sizes, extrude (with taper and twist), revolve, sweep, loft, screw holes, fillet, chamfer, shell, union and subtract, built on the OpenCascade kernel. Every step stays in **History**, so you can change it later.
- **Made for 3D printing:** checks that parts are solid and fit your printer, then saves 3MF or STL or opens your slicer.
- **AI assistant:** say what to build and watch it model with the same tools you use, with Claude, Gemini, ChatGPT or a local model. Claude Desktop and other AI apps can build in ShaperBuild too (MCP).
- **Tablets and phones:** the same app with bigger buttons, made for fingers: as an Android app or in the browser, also without internet.
- **Cloud designs:** sign in to keep designs in the cloud and open them on any computer, tablet or phone. Optional: everything else works without an account.
- **Quick to start:** ready-made examples, step-by-step tutorials, SVG import and picture tracing, in English and Norwegian.
- **Works with other tools:** STEP, STL, 3MF, OBJ, GLB, USDZ, DXF and SVG; 2D drawings as PDF.

<p align="center">
  <img src="docs/screenshot-visualization.jpg" width="49%" alt="A twisted shape in visualization mode with materials">
  <img src="docs/screenshot-examples.jpg" width="49%" alt="Ready-made examples on the home screen">
</p>

## Download

Get the installer for your system from the **[latest release](https://github.com/BerdalYe/ShaperBuild/releases/latest)**:

- **Windows:** `ShaperBuild-Setup-x.y.z.exe` (recommended: it updates itself), or `ShaperBuild-x.y.z-x64.msi` for computers managed by an IT department (Group Policy, Intune…). The MSI tells you when a new version is out but does not install it by itself; use one of the two, not both.
- **macOS:** `ShaperBuild-x.y.z-arm64.dmg` (Apple Silicon) or `-x64.dmg` (Intel)
- **Linux:** `.AppImage` or `.deb`
- **Android tablet or phone:** `ShaperBuild-x.y.z.apk` (see [Tablets and phones](#tablets-and-phones))

Once installed with the `.exe`, ShaperBuild keeps itself up to date.

The installers are not signed with a paid certificate, so the first launch shows a warning:
- **Windows:** "Windows protected your PC" → *More info* → *Run anyway*.
- **macOS:** drag ShaperBuild to Applications and open it. When macOS says it "could not verify" the app, click *Done*, then open **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to ShaperBuild (on macOS 14 or older: right-click the app → *Open* → *Open*). You only do this once.

<details>
<summary>macOS says ShaperBuild "is damaged and can't be opened" (versions up to 1.3.0)</summary>

The app is fine: macOS refuses apps that are not signed at all, and newer versions are signed for free ("ad-hoc"). For an older one, open **Terminal** and run:

```sh
xattr -cr /Applications/ShaperBuild.app
codesign --force --deep --sign - /Applications/ShaperBuild.app
```

Then open the app as usual.
</details>

## Tablets and phones

The same ShaperBuild, laid out for fingers. A tablet looks much like the computer, with bigger buttons. On a phone the tools are at the bottom, a tool's settings slide up over them, and the rest is in the **…** menu. Designs are the same files everywhere: save them to the cloud, or send them as a file.

- **Android 10 or newer:** download the `.apk` from the [latest release](https://github.com/BerdalYe/ShaperBuild/releases/latest) on the device and open it. Android asks once whether your browser may install apps. A newer version is offered in the app; install it over the old one and your designs stay.
- **iPhone, iPad and everything else:** the web version runs in the browser (Safari from iOS 16.4, or a Chrome, Edge or Firefox from 2023 or later). *Share → Add to Home Screen* gives it an icon and a window of its own. After the first visit it works without internet. (It has to be put on a web address first: see [Web version](#web-version).)

| Fingers | |
|---|---|
| Turn the view | Drag with one finger |
| Move and zoom | Two fingers |
| Select | Tap · double-tap for the whole body · **Select more** to add to the selection |
| More choices | Press and hold |
| Select with a box | Press and hold, then drag |
| Draw | Drag with a drawing tool, or tap where it starts and type the sizes |
| Pull a face or an edge | Drag its arrow |
| See everything | Double-tap beside the design |

Good to know:

- Designs are kept **in the app** (or the browser), on that device. Deleting the app, or the browser's website data, deletes them too, so save important ones to the cloud or as a file.
- To print, save the 3MF or STL file or **Share** it to your slicer or printer's app.
- The AI assistant, *Continue with Google* and *Open in* a slicer are only in the desktop app. If you signed up with Google, use *Forgot your password?* to choose a password for the same account.
- Big designs need more memory than small devices have.
- A computer with a touch screen can use this layout too: *Settings → Layout*.

## 3D printing

Click **3D Print** (Ctrl+P / ⌘P). ShaperBuild checks your design before you print:

- every body is a **closed, solid shape** (no holes in the surface),
- it **fits your printer's bed** (Prusa, Bambu Lab and Creality presets, or your own size),
- it isn't tiny or huge by mistake, and whether bodies overlap.

It shows the size, volume and roughly how much plastic it takes. Then save a **3MF** (recommended) or **STL** file — placed on the bed, one file or one per body — or click **Open in** to send it straight to PrusaSlicer, Bambu Studio, OrcaSlicer, UltiMaker Cura or Creality Print if one is installed.

## Getting started

The first time you open ShaperBuild it asks for your language: **English** or **Norwegian (bokmål)**. Everything follows the choice — tools, hints, menus, messages, file dialogs and drawings, with decimal commas in Norwegian (typing `12,5` or `12.5` both work). Change it later under **Settings → Language**; the window restarts and your open design stays as it was.

Then it offers an **interactive tutorial** (about 3 minutes). It shows you how to move around, draw a rectangle, pull it into 3D and round its edges, and it waits for you to try each step.

There are **13 tutorials** in all, from easy to hard, under **Help → Tutorials** and on the home screen:

- *Beginner:* the basics · shapes, moving and cutting · exact sizes in sketches · push and pull faces
- *Intermediate:* round, bevel and hollow · revolve · a plate with a row of holes · text and engraving
- *Advanced:* changing a design later with History · sizes with names (variables) · materials, light and pictures · getting ready to 3D print · 2D drawings

The home screen shows the next tutorial to do and ticks off the ones you have finished.

Your designs go in **Documents/ShaperBuild** unless you pick another folder (**Settings → Save designs in**). Open and save dialogs start in the folder you used last.

Finding your way around:

- **Tools** are on the right, with names, grouped into Sketch, Model, Transform, Shapes and Inspect. Hover one to see what it does and its key.
- **Search tools** (Ctrl+K / ⌘K) finds any tool or command by name or purpose — try "hole", "round" or "print".
- **Items** on the left lists everything in your design: bodies, meshes, sketches, planes and images. Hide, rename, recolour or delete them there, and sort them into **folders** — folders can hold other folders (the folder button at the top, or drag items and folders onto a folder).
- **History** (the tab next to Items, or Shift+H) lists every step that made your design, in order. Click a step to change it.
- The **bar at the bottom** suggests tools for whatever you selected. While a tool is active, a hint there tells you what to do next.
- The **buttons under the view cube** fit the view, jump to standard views, zoom, and switch on **Orbit** or **Pan** mode for dragging with the left button. Hover a button to see what it does; the **mouse** button explains every way to move around.
- Drag the inner edge of the **Items** list or the **tools menu** to make it wider or narrower (double-click the edge for the normal width).

## What it does

**Sketch** – Line, Rectangle (corner, centre or 3 points), Circle, Arc, Polygon (or **Star**, with any number of points), Spline (through points or shaped by control points), Ellipse, **Text**, Point, Trim, **Round corner** (rounds or cuts the corners of a shape; its sizes stay as they are), Offset (a whole outline or single curves, with corners that still meet), Pattern (rows, grids or around a point), Project and Construction lines. Click the grid, any flat face, a reference plane, a picture or an existing sketch to draw on it. Points snap to ends, midpoints, centers, body corners, alignments and the grid. Start typing while drawing to enter exact sizes (Tab moves between boxes, Enter applies). Closed shapes turn into regions you can click.

**Text** – Type a name or label, pick Bold, Regular or any font file, set the letter height and click where it goes. The letters come out selected, so pressing E raises them (or a negative height engraves them).

**Planes, axes and pictures** – The **Plane** tool adds a flat surface to draw on: at a distance from or tilted to the grid, a face or another plane, halfway between two faces, through three points, across a curve, through a line at an angle, or parallel to a face through a point. The **Axis** tool adds a reference axis (through two points, where two planes meet, through a round face, along an edge, or standing on a face) to revolve or turn things around. **Import** a PNG or JPG to trace over: type its real width, make it more or less see-through, and draw on it, or click **Trace outline** to turn its dark (or opaque) shapes into a sketch in one go.

**Constraints and dimensions** – Sizes you type become dimensions you can click and change later; the sketch follows. Click a shape (or a sketch in Items) and its **Width**, **Height** and diameters appear in the bar at the bottom: type a new size and the sketch, and every body made from it, follows. Or just **drag**: pull a side of a shape to stretch it, a corner to change width and height at once, or the rim of a circle to change its size. Grab the inside of a shape (or a circle's centre) to move just that shape. The size labels count along, and bodies made from the sketch follow when you let go. Sizes typed with a variable stay as they are. Curves the constraints hold completely in place turn green. Lines drawn level or upright stay that way, and rectangles stay rectangles when you drag them. Select curves or points and use **Constrain** for parallel, perpendicular, equal, tangent, concentric, midpoint, on-curve, coincident, symmetric, lock/unlock, disconnect, angle and distance. The **Dimension** tool (D) adds lengths, diameters, radii and distances.

**Model** – Extrude (also push/pull of faces: grow a body or cut into it; with a **taper**, a **twist** and a different **size at the end** for twisted and tapering shapes, a **start offset**, **up to** a face or plane, or **through everything**), Revolve (also as a **helix** for springs and threads), Sweep (with **twist** and a different **size at the end**, for twisted vases, screws and tapers), Loft, Fillet, Chamfer (one or **two distances**; when some edges are too short for the size, the rest are still rounded and you are told how many were left), **Hole** (click flat faces to make holes for M2 to M12 screws that slide through, screw in or go in a heat-set insert; plain, with a step for the screw head or countersunk; right through or to a depth), Shell, Draft, Split, Union, Subtract and Intersect (each can **keep the originals**). Every tool shows a live preview before you apply it. Select a region or face and drag its blue arrow to extrude directly.

**Wrap & Emboss** – Put text or a logo on a part: pick the sketch shapes and a face, and raise or engrave them. It works on flat faces, round ones (a cup, a can, a handle — outside or inside), balls, cones, rings and free-form surfaces. On round faces the shapes are rolled on without stretching; on balls and other curved faces they keep their size where the sketch faces the surface and bend with it further out.

**Editable history** – Every step is remembered: extrude, fillet, shell, sweep, emboss, move, scale, mirror, split, draft, pattern, shapes and more. Open **History**, click a step and type a new value (say, make the first extrude taller, move a part further, or shift a cut): every later step is redone on top of it, so fillets, holes and push/pulls follow. Changing a sketch (a dimension, a curve, even trimming or redrawing a line) updates the bodies made from it, and sketches drawn on a face move with that face. Mirror, Split and Draft planes taken from a face follow that face. Steps can be renamed (double-click), turned off with one click on their eye (they are skipped, not deleted) or deleted; selecting a body marks the steps that made it. To take back one step of a body without losing the steps after it, select the body and click **Undo Union** (or Undo Fillet, Undo Move…) in the bar at the bottom: the step is turned off, and *Turn on again* brings it back; if a later step no longer fits (a fillet that has become too big), it is marked in red and skipped until you fix it. **Roll back** to any step to see the design as it was then (new steps go in at that point), then roll forward again. The filter button lists only the steps that made the selected items, and **Merge history** turns all steps into one fixed step.

**Variables and formulas** – Any number field takes a formula: `20 + 5`, `1in + 2mm`, `1' 6"`, `width / 2`, `max(a, b)`, `sin(30)`… Add variables (lengths, angles or plain numbers) at the top of the History tab and use their names anywhere. Values typed with a variable stay linked: change the variable and every size made from it updates, including sketch dimensions (marked ƒ). Renaming a variable updates every formula. Number fields also have − / + buttons, and you can drag a field's name left or right to change it.

**Transform** – Move/Rotate with a gizmo or exact values (each drag of an arrow or ring is saved as soon as you let go, so you can keep moving without pressing Done; with *Make a copy*, the copy is what moves on; picking single curves or shapes of a sketch moves just those, and **Duplicate** copies them and lets you drag the copy into place), Translate (from one point to another), Rotate around an axis, Align (put a face, edge or corner onto another), Scale (uniform, or X/Y/Z separately for meshes), Mirror, Linear patterns in up to three directions, Circular patterns, Duplicate.

**Shapes** – Box, Cylinder, Sphere, Cone and Torus, placed by clicking.

**Inspect** – Measure lengths, areas, volumes, distances and angles (**pin** a distance to keep it on screen); Section view with solid cut faces; X-ray (see-through bodies, Shift+X).

**View** – Display as shaded, **wireframe** or **zebra stripes** (to check how smoothly surfaces join), with or without **hidden edges** dashed. **Isolate** (Shift+I) shows only the selected items until you click *Show all*. **Save a view** (camera and section) from the views menu and go back to it any time; saved views are kept in the design.

**Visualization** – Lit like a photo studio, with soft shadows. 32 materials in groups with search (plastics, carbon fibre, paints, metals such as steel, gold and copper, glass, three woods, concrete, stone, marble, leather, fabric…) with any colour or hex code. Wood, brushed metal, carbon fibre, concrete, marble, leather and fabric have real **textures** (grain, brushing, weave), and any picture can be used as a texture too; set the texture size with a slider. Change a body's roughness, opacity and see-through. Put pictures (logos, labels) on bodies as **decals**. Turn the light and the sun's height, set the brightness and the camera's field of view. **Screenshots** up to 8K, with a transparent background if you like.

**2D drawings** – Front, top and side views with hidden lines dashed, overall sizes, an optional 3D view, a **section** through the middle (hatched) and an enlarged **detail** view, in 1st-angle (Europe) or 3rd-angle (USA) layout on A4–A1, Letter or Tabloid, landscape or portrait, at a standard scale you choose. The title block has title, drawing number, drawn by, material and revision, plus notes; they are kept with the design. Save as PDF, SVG or DXF.

**STL and mesh files** – Import STL (binary or text), OBJ and 3MF. Meshes can be moved, scaled, mirrored, patterned and combined with solids (union / subtract / intersect). *Mesh → Solid* turns a mesh into an editable solid, merging flat triangles into real faces so you can push/pull and fillet them.

**Files** – Save designs as `.shaperbuild`. Every save keeps the version before it: *File → Versions…* lists them and restores any one as the latest. On the home screen, the **⋯** menu on a design renames, duplicates, shows versions or moves it to the bin. Export STL, 3MF, OBJ (with a colour file), STEP, **GLB** (with colours and textures, for web and 3D viewers), **USDZ** (AR on iPhone and iPad), DXF (sketches, for laser cutters) and PNG images. Import STEP, DXF (with its blocks) and **SVG** (each becomes a sketch at its real size, with circles and round corners you can still change) and pictures (PNG, JPG, WebP, GIF, BMP). Autosave with crash recovery. Drag and drop files onto the window. Unlimited undo/redo: the undo button says what it will undo, and right-clicking it lists the latest changes so you can go back several at once.

The geometry engine is [OpenCascade](https://dev.opencascade.org/) (a real B-rep CAD kernel, through `replicad-opencascadejs`), with [Manifold](https://github.com/elalish/manifold) for mesh booleans.

## Accounts and cloud designs

Sign in from the home screen (email and password, or Google) to save designs to the cloud and open them on any computer, tablet or phone: *File → Save to Cloud*, or the **Cloud designs** list on the home screen. A cloud design saves back to the cloud with Ctrl+S; if it was changed on another computer meanwhile, ShaperBuild asks before replacing it. Only you can see your cloud designs, and *Delete account* removes the account and all of them. Accounts are optional: everything else works without one. To connect your own Supabase project, see [docs/ACCOUNTS.md](docs/ACCOUNTS.md).

## Examples

The home screen has ready-made example designs. Each one is built step by step when you open it, so its History is there to change: sizes, counts, twist, text and colours.

## AI assistant

Click **AI** in the top bar and say what to build: *“a 60 × 40 × 6 mm plate with a 4 mm hole in each corner and rounded corners”*. The AI builds it with the same tools you use: shapes, sketches (with splines, slots, ellipses, stars, rounded rectangles, walls, holes and repeated or mirrored copies), extrude (also twisted and tapered), revolve, loft, sweep, fillet, chamfer, shell, union/subtract, move, patterns, mirror and colours. Every step shows up in History, and **Undo this** takes back everything it did for one request. It checks its work with a picture of four views (iso, front, top, right) and hides sketches it has used. It writes text, flat or wrapped around round shapes.

- **Claude** (Anthropic): paste your API key from [console.anthropic.com](https://console.anthropic.com/settings/keys) in the AI settings and pick Opus (most capable), Sonnet or Haiku (faster and cheaper). You pay Anthropic per use; a request usually costs a few cents.
- **Google Gemini**: get a key at [aistudio.google.com](https://aistudio.google.com/apikey) (Google has a free tier with daily limits), paste it, and click **Find models**.
- **OpenAI (ChatGPT)** and **OpenRouter** (many AI models with one key) work the same way.
- **Ollama** or **LM Studio** run an AI on your own computer: free, no key. Install one, download a model in it, keep it running, and click **Find models**.
- **Other**: any service with an OpenAI-style API; type its address (usually ending in `/v1`). For the services above the app fills in the address itself.

Pick a model that can use tools (function calling). Each service keeps its own key, stored encrypted on your computer and only sent to that service.

**Other AI apps (MCP).** Turn on *Let AI apps use ShaperBuild* in the AI settings, and apps that support the Model Context Protocol can build in the open ShaperBuild:

- **Claude Desktop**: click **Add to Claude Desktop** in the AI settings, then quit Claude Desktop completely (on Windows: right-click its icon by the clock → Quit) and open it again. (By hand: Claude's *Settings → Developer → Edit Config*, and paste the snippet the AI settings show.)
- **Claude Code**: run the `claude mcp add --transport http shaperbuild …` command shown in the settings.
- **Other apps** (Cursor, VS Code, …): the server is at `http://127.0.0.1:45839/mcp` and needs the `Authorization: Bearer …` header shown in the settings.

The server only answers this computer, needs the secret token, and refuses web pages. *Make a new token* locks out apps that used the old one.

## Selecting

- Click selects a face, edge, curve or region; double-click selects the whole body. The **filter** in the status bar limits clicks to bodies, faces or edges.
- Drag a box over empty space: **left to right** selects what is fully inside, **right to left** (dashed green) selects everything the box touches.
- Right-click → **Select through…** lists every face under the pointer, also the ones hidden behind others.
- The menu next to **Snap** chooses what to snap to (endpoints, midpoints, centres, intersections, body corners, curves, guides, grid). Click the **grid size** in the status bar to lock it.

## Mouse and keys

| | |
|---|---|
| Orbit | Right-drag · hold Space and drag · arrow keys (trackpad: two-finger swipe) |
| Pan | Middle-drag or Shift + right-drag · Shift + Space and drag · Shift + arrow keys |
| Zoom | Scroll wheel or pinch · + and − |
| Select | Click (adds to the selection) · double-click a face for its whole body · drag on empty space for a box |
| Standard views | View cube, keys 0 (iso), 1 (front), 3 (right), 7 (top), or Ctrl+1–7 (reset, front, back, top, bottom, right, left) |
| Look at a face | Tap Space with the pointer over it |
| Zoom to fit | Z |
| Tools | L line · R rectangle · C circle · A arc · P polygon · B spline · T trim · D dimension · E extrude · Q revolve · F fillet · H shell · U union · M move · K measure · X section |
| Undo / redo | Ctrl+Z / Ctrl+Y (⌘ on Mac) |
| Find a tool | Ctrl+K (⌘K on Mac) |
| Use the last tool again | Enter (or right-click → *Repeat*) |
| Design history | Shift+H |
| Touch screen | See [Tablets and phones](#tablets-and-phones) |
| Constraints | Shift+A parallel · Shift+P perpendicular · Shift+V horizontal/vertical · Shift+E equal · Shift+T tangent · Shift+C concentric · Shift+N coincident · Shift+M midpoint · Shift+L lock |

Press **?** or use *Help → Keyboard Shortcuts* in the app to see everything. **Settings → Keyboard shortcuts** switches to an alternative set of keys (V revolve, W sweep, I spline, G polygon, X search, Tab selection filter…) and lets you change any key, or edit them all as JSON. See [DECISIONS.md](docs/DECISIONS.md) for how conflicts are handled. Laptop without a mouse? Use the Orbit and Pan buttons, or set *Settings → Scroll wheel / two-finger swipe* to orbit.

## Not there yet

IGES, Parasolid and DWG files, AI rendering, AR, apps in the App Store and Google Play, sharing designs with a team, and video tutorials. [DECISIONS.md](docs/DECISIONS.md) lists what works differently from the specification and why.

## Updates

The installed app checks GitHub for new versions. On Windows and Linux it downloads them in the background and shows **Restart to update** in the top bar; on macOS, and for the Windows MSI, it shows a **Download** button instead (self-updating on macOS needs an Apple Developer signature, which the free build does not have, and MSI installs are normally updated by whoever manages the computer). Turn checks off in Settings, or use *Help → Check for Updates…*.

To publish a new version, push a tag like `v2.1.0` (or create a release with that tag on GitHub). CI builds the installers, uses the tag as the version, and attaches the files the updater needs.

### Android app

Android only installs an update that is signed with the same key as the version before it, so the release needs that key. Add two repository secrets (*Settings → Secrets and variables → Actions*): `ANDROID_KEYSTORE_BASE64`, the key file as base64 text, and `ANDROID_KEYSTORE_PASSWORD`. **Keep a copy of the key file and its password somewhere safe:** without them nobody can update the app on people's devices. Without the secrets the release has no `.apk`.

### Web version

`npm run web` puts it in `dist-web/`: plain files for any web server. To have GitHub host it for free, choose **GitHub Actions** as the source under *Settings → Pages*. After that every release also updates the web version, and *Actions → Web version → Run workflow* does it straight away.

## Run from source

Needs [Node.js](https://nodejs.org/) 20 or newer.

```
npm install
npm start
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests and geometry kernel tests (runs OpenCascade in Node) |
| `npm run test:e2e` | Drives the real app through sketching, modelling, STL import, save/open and export. On Linux run it with `xvfb-run -a`. Screenshots go to `test-output/`. |
| `npm run dist` | Builds an installer for your system into `dist/` |
| `npm run web` | Builds the version for browsers into `dist-web/` |
| `npm run android` | Builds the Android app into `dist/`. Needs a JDK (17 or newer) and the Android SDK (`ANDROID_HOME`, with `build-tools` and `platforms;android-35`) |
| `npm run vendor` | Refreshes the files copied into `src/vendor/` after upgrading three or manifold-3d |
| `node tools/i18n-extract.mjs` | Lists English text that has no Norwegian translation yet |

**Translations.** Write text in the code in English; it is looked up in `src/i18n/nb.js` when shown. `npm test` fails while any text is missing a Norwegian translation or a translation drops a `{placeholder}`.

## Project layout

```
electron/        main process: window, native menu, file dialogs, app:// protocol, AI service calls and the MCP server
src/
  app.js         app controller: document, selection, snapping, previews, shortcuts
  commands.js    document changes (apply kernel results, delete, duplicate, …)
  fileops.js     open / save / import / export
  core/          pure logic: units & expressions, 2D geometry, constraint solver, planes, document + undo, file formats, languages
  i18n/          translations (nb.js: Norwegian bokmål; electron/i18n.cjs has the native menus)
  platform/      what the desktop shell does, for browsers and Android (files on the device, sharing, accounts)
  kernel/        geometry kernel (OpenCascade + Manifold) running in a Web Worker
  view/          three.js viewport: camera, grid, view cube, GPU picking, bodies, sketches, overlays
  tools/         interactive tools (select, sketch, modelling, transform, measure, section)
  ai/            tools for AI assistants (tools.json: names, descriptions, inputs)
  ui/            panels: items, tools menu, tool options, context bar, dialogs, home screen, touch layout
android/         the Android app around the web version (Java, no libraries)
tests/           unit, kernel and end-to-end tests
tools/           helper scripts, and the web and Android builds
build/           app icon
```

## Licence, third-party software and privacy

ShaperBuild is free and open-source software under the [GNU General Public License, version 3 or later](LICENSE). Anyone may use, copy, change and share it, also commercially, but copies and changed versions must stay open source under the same licence, with their source code available. It comes with no warranty. Contributions are welcome through pull requests and are shared under the same licence. Copyright © 2026 BerdalYe and contributors.

ShaperBuild uses OpenCascade via replicad-opencascadejs (LGPL-2.1, kept as a separate, replaceable library), Manifold (Apache-2.0), three.js (MIT), opentype.js (MIT), the Inter font (OFL-1.1), the Anthropic SDK for the AI assistant (Apache-2.0) and Electron (MIT). [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists everything with versions and where the licence texts are; the app shows them under *Help → Open-source licences*.

ShaperBuild collects no personal data unless you make an account. It only goes online for the update check, your cloud designs when you sign in, and the AI assistant if you set it up ([PRIVACY.md](PRIVACY.md)). [LEGAL.md](docs/LEGAL.md) is a checklist of what else to keep in mind when sharing or selling it (checking the name, tax and consumer rules).
