# From a STEP file to a guide a teammate can open

This is the checklist for turning the real CAD file (a STEP file) into a step-by-step guide.
It is written for someone who does not use CAD, working on Windows in PowerShell.

Every command below was run, exactly as written here, on a rehearsal: the stand-in server model
converted as a private guide called `rehearsal-standin`. The outputs shown are what it printed.
For your own file, change only these words:

| In the commands below | Put in instead |
| --- | --- |
| `standin-4u.step` | the name of your STEP file (no spaces in the name is easiest) |
| `fixtures\standin-4u\standin-4u.step` | where your STEP file is now, for example `"$HOME\Downloads\server.step"` |
| `rehearsal-standin` | a short name for the guide: lower-case letters, digits and dashes only, for example `server-x1` |
| `2026-11-17` | the date in the name of the file you saved |

Two words used below:

- **Converting** reads the STEP file and writes three files the page can show: `model.glb` (the
  3D shapes), `parts.json` (the list of parts and where they sit) and `_report.json` (the checks).
- **The guide** is one more file, `guide.json`: the steps, written in "Write the steps".

## Read this first: what must never happen

- The STEP file, or anything converted from it, must **never** go under `public\`. Everything under
  `public\` goes into the public website.
- It must **never** go into git. The folder `guides-private\` is ignored by git on purpose. Keep the
  STEP file and everything made from it in that folder.
- It must **never** be published. `npm run deploy` publishes only the guides listed in
  `package.json` (today: only the stand-in). Never add the real guide's name to that list.
- It must **never** be pasted, attached or uploaded anywhere: not into a chat (including an AI
  chat), not into an email, not into an online 3D viewer or file converter, not into a shared drive
  that people outside the team can open. The same goes for screenshots of it and for the guide file.
- Never start the page with `npm run dev -- --host`. That opens the page to other computers on the
  network. The dev server has locks against this: it never hands out a file from
  `guides-private\` or `.cache\` directly (to any computer, this one included); with `--host` it
  opens no private guide at all and says so in PowerShell; and it gives a private guide only to
  its own page, not to another page or tool open on this computer. Do not rely on the locks; do
  not use `--host`.

## Before you start (once)

Open PowerShell in the project folder. Your copy of the project may be somewhere else.

```powershell
Set-Location E:\desktop\Documents\codingprojects\assembly-guide
```

Check that the converter's Python is set up. It prints `True`. If it prints `False`, ask the
person who set up the project; nothing below works without it.

```powershell
Test-Path .venv\Scripts\python.exe
```

## Step 1. Put the STEP file in the private folder

Make the folder once:

```powershell
New-Item -ItemType Directory -Force guides-private\cad
```

Copy the STEP file into it:

```powershell
Copy-Item fixtures\standin-4u\standin-4u.step guides-private\cad\
```

(The rehearsal also copied the stand-in's hints file; you will only have one later, see Step 3.)

```powershell
Copy-Item fixtures\standin-4u\standin-4u.hints.json guides-private\cad\
```

Check that git ignores it. It prints the file's name back, which means "ignored". If it prints
nothing, stop and ask: the file would end up in git.

```powershell
git check-ignore guides-private\cad\standin-4u.step
```

```text
"guides-private\\cad\\standin-4u.step"
```

## Step 2. Convert

```powershell
npm run convert -- guides-private\cad\standin-4u.step --id rehearsal-standin --out guides-private\rehearsal-standin
```

Always give `--out guides-private\<name>`, so that it is plain where the guide goes. If you leave
it out, the guide is still written to `guides-private\<name>` and the command says so. The command
writes under `public\` only for the project's own models (the stand-in, and a small test model
called "spike"): the guide's name must be a published one, and the STEP file must lie in the
project's `fixtures\` or `tools\` folder. For your file it refuses. It judges by where the folder
really is, so a shortcut folder that leads into `public\` is refused too, and so is `--out` written
in an unusual way (starting with `\\`, or with a colon in a name):

```text
Not converted: --out public\guides\rehearsal-standin is under public\, which goes into the public website, and the STEP file is in guides-private. Use --out guides-private\rehearsal-standin.
```

When it goes well it prints where things go, a few lines from the reader, the report (Step 3), and
ends like this:

```text
Converting guides-private\cad\standin-4u.step
  cache:  .cache\convert\f83d4da9621f2f29
  output: guides-private\rehearsal-standin
  Hints file: ...\guides-private\cad\standin-4u.hints.json (found beside the STEP file)
  Up is +Z (the default) and the front faces -Y (the default). The FRONT label on the floor of the viewer goes on that side. If it is on the wrong side, convert again with --front and one of -Y, +Y, -X, +X.
read_ocp: reading standin-4u.step
read_ocp: 158 occurrences (143 parts), 35 unique part shapes, source units mm
read_ocp: time: opening the file 1.2s, meshing part shapes 0.3s
read_ocp: complete in 1.5s: 26344 triangles in 35 part shapes
Report for "rehearsal-standin": PASS WITH WARNINGS - usable, worth a look
  WARN  ...
  PASS  ...
Reading time: 2.2s including starting Python (the reader's "time:" line above splits the rest)
Packing time: loading and welding 0.01s, simplifying 0.01s, working out the blow-up 1.74s, compressing 0.02s
Wrote model.glb, parts.json and _report.json to guides-private\rehearsal-standin
```

### How long it takes, and stopping it

The stand-in (143 parts) takes a few seconds. A real product with thousands of parts can take
from several minutes to an hour or more, most of it "meshing": turning each part shape into the
small flat triangles a screen can draw. The reader says how far it is every few seconds.

**You can stop it at any time** (Ctrl+C, closing the window, the computer going to sleep). Run the
**same command again** and it carries on: every part shape already done is kept in
`.cache\convert\`, and it says so:

```text
read_ocp: 13 of 35 part shapes were already made by an earlier run that stopped; carrying on with the rest
```

`model.glb` and `parts.json` are then exactly the same, byte for byte, as from a run that was
never stopped. (`_report.json` was the same too in every rehearsal run, but the proof below does
not insist on it.) A stopped run never leaves a half-written guide that looks finished.

To work in slices on purpose, add `--max-seconds` (seconds of meshing per run):

```powershell
npm run convert -- guides-private\cad\standin-4u.step --id rehearsal-standin --out guides-private\rehearsal-standin --max-seconds 600
```

A run that runs out of time prints this, ends with exit code 3, and writes nothing to the output
folder. Run the same command again until it ends with "Wrote model.glb, parts.json and
_report.json".

```text
Not finished yet. The time limit (--max-seconds 0.2) ran out. 3 of 35 part shapes are turned into triangles so far, and they are kept. Nothing was written to the output folder.
Run the same command again; it carries on from where it stopped.
```

(The stand-in was already finished in the rehearsal, so this command just converted it again in
two seconds; the lines above are from the stop-and-continue test in `tools\convert\resume_check.mjs`.)

If you want proof that stopping and carrying on works on your file before you rely on it, this
converts a copy of it about eight times, stopping it in different ways, and compares the results.
It is slow (about eight conversions) and keeps everything in `guides-private`:

```powershell
node tools/convert/resume_check.mjs guides-private\cad\standin-4u.step
```

It ends with `Every case passed: ...` or names the case that failed.

## Step 3. Read the report

The report is printed at the end of every conversion and kept in
`guides-private\rehearsal-standin\_report.json`. Each line starts with one word:

- **PASS**: fine, nothing to do.
- **WARN**: the guide works, but something is worth a look. Each warning ends with what to do.
- **FAIL**: the guide cannot be used. **Nothing is written** (a guide already in the folder is left
  exactly as it was) and the failing report goes to `_report.failed.json` next to it. Fix the
  problem and convert again.

The first line sums it up: `PASS`, `PASS WITH WARNINGS - usable, worth a look`, or a failure.

The common ones on a real file:

| What the report says | What it means | What to do |
| --- | --- | --- |
| WARN "The whole assembly measures only ..." or "... which is 12.0 m" | The file was probably exported in the wrong units (inches read as millimetres, or the other way). | Check the size it prints against the real product. If it is wrong, ask for the STEP file to be exported again in millimetres, and convert again. |
| WARN "... parts have no usable name in the CAD file" | Some parts have no name, so they are listed as `unnamed-...` when you write the steps. | It still works. If there are many, ask for the parts to be named in CAD and the file exported again. |
| WARN "The name "BRACKET" is used for 2 different shapes" | Two different parts share a name. | When writing the steps, check which part lights up. |
| FAIL "The 3D model is drawn with ... triangles, more than the 1,500,000 ..." or "The model file is ... MB" | The model is too detailed to show smoothly. The heaviest shapes are listed under the report. | Ask for fine detail (threads, logos, tiny fillets) to be removed or simplified in CAD, or for parts nobody needs to see to be left out of the export. |
| WARN "The base was picked automatically ... and may not be the floor" | The base is the part that stays put while the rest is taken off it. The converter guessed. | Open the guide (Step 4) and blow it apart. If the wrong part stays put, write a hints file (below). |
| WARN "The blow-up was not worked out, because the converter ran out of time" | The guide works, but parts do not move apart. | Convert again with a larger `--max-seconds`, for example 2400. |
| FAIL "The conversion stopped before the whole file was read" | Not every part shape was meshed. | Run the same command again. |
| FAIL "The hints file ... names ... that is not in this model" | A name in the hints file is misspelt. | Fix the hints file (the report suggests the closest real name) and convert again. To see the real ids, convert once with `--hints none` and look in `parts.json`. |

### The hints file: naming the base, and parts that move together

Some things cannot always be worked out from the shapes: which parts are the base (a chassis made
of a floor and separate walls), and which parts move as one piece (a board with its sockets). You
say so in a small text file **beside the STEP file, with the same name and `.hints.json` at the
end**, for example `guides-private\cad\standin-4u.hints.json`. The converter finds it by itself and
prints which hints file it used. The ids are the ones in `parts.json` (open it in Notepad and
search for the part's name). `base` lists the parts that stay put; `units` lists sets of parts
that move as one piece (a whole group by its id, or a list of part ids). Either may be left out.
The stand-in's hints file says the board and the parts soldered to it move as one:

```text
{
  "units": [
    [
      "standin-4u#0/mainboard#0/mainboard-pcb#0",
      "standin-4u#0/mainboard#0/socket-0#0",
      "standin-4u#0/mainboard#0/socket-1#0",
      "standin-4u#0/mainboard#0/dimm-slots-a#0",
      "standin-4u#0/mainboard#0/dimm-slots-b#0"
    ]
  ]
}
```

A base would be written as `"base": ["standin-4u#0/chassis#0"]`.

Then convert again (Step 2). A misspelt id is never ignored: the report fails and says so.

### When the report says parts are boxed in and suggests a set

Some products have parts fastened from the inside: fans screwed to the underside of a cover, a
handle screwed on from behind a front panel. Those screws cannot come out while the product is
closed, so the report says they are "boxed in". In real life such a set is put together first and
fitted as one piece. The report then adds a warning that names the set, and the convert command
writes it as a ready hints file and prints the line to run, for example:

```text
The suggested sets are written as a ready hints file: .cache/convert/0c1d2e3f4a5b6c7d/suggested.hints.json. To try them, run:
  node tools/convert/convert.mjs guides-private/cad/box.step --id box --out guides-private/box --front '+X' --hints .cache/convert/0c1d2e3f4a5b6c7d/suggested.hints.json
```

The line works as it stands in PowerShell and in Git Bash: paths are written with forward
slashes, and anything with a space or another sign in it is in quotes. Copy the line and run it,
and look at the blow-up again (Step 4): the set should now come off in one piece, and the warning
about boxed-in parts should be gone or shorter. Running the same line again still works: a run
never clears away the hints file it was given. Any other run that has nothing to suggest clears
the file out of `.cache`, so to keep it, copy it to where the command says (beside the STEP file,
as its own hints file). If the set is wrong, open the copy in Notepad, take out the parts that do
not belong, and convert again.

Nothing is written, and no line is printed to run, in two cases. If you already gave a hints file
that names some of the same parts, the command lists the ids, and you put them in your own file.
If the checks failed (a hints file that names ids not in the model, say), the command lists the
ids of the sets after the failure: put the failure right first, then convert again.

## Step 4. Look at the result

Start the page on this computer:

```powershell
npm run dev
```

Then open this address in the browser: <http://localhost:8840/#/g/rehearsal-standin>

The model opens as any guide does, with this line under its name, in the walkthrough and in
"Write the steps": "Private guide: it is only on this computer and is not on the public site. Do
not share it." That line is the sign the page found the private folder. No copy under `public\` is
needed, and none must be made.

Look at the words FRONT and REAR on the floor under the model. Which side is the front cannot be
worked out from the file, so the converter takes it from `--front` (it prints which side it used,
near the top, as "the front faces ..."). If the words are on the wrong sides, convert again with
`--front` and the side that really is the front: one of `+X`, `-X`, `+Y` or `-Y` (with `--up +Y`:
`+X`, `-X`, `+Z` or `-Z`). For example:

```powershell
npm run convert -- guides-private\cad\standin-4u.step --id rehearsal-standin --out guides-private\rehearsal-standin --front +X
```

Press Ctrl+C in PowerShell to stop the page when you are done.

(In the rehearsal the page was started as `npx vite --port 8845 --strictPort`, because port 8840
was kept free for the owner; it works the same.)

## Step 5. Write the steps

Open "Write the steps": <http://localhost:8840/#/g/rehearsal-standin/write>

It takes one of three inputs:

1. **A step spreadsheet** (the template can be downloaded on that screen): the order, the parts,
   the tool, the torque and the warnings. You check the matches.
2. **A parts list (BOM)**: parts and quantities only. The order is a suggestion, and you write
   each instruction.
3. **A Word procedure, or text pasted in**: read by patterns. You check every step.

Your file is read in the browser, on this computer; nothing is sent anywhere. The tool matches each
row to a part of the model and asks about the ones it is not sure of. Drafts are kept in the
browser; save a draft as a file to be safe. When nothing is left open, use **"Save the finished
guide"**. The browser saves a file such as `rehearsal-standin.guide.2026-11-17.json` in your
Downloads folder.

Some CAD systems write a bought part's number inside its name, for example
`cots_Vendor_GN_425-8-88-BT v4`. A row with the part number `GN 425-8-88-BT` still finds that part,
and the row says "the part number is written in the CAD name". The version and count the exporter
adds to every name (` v4`, `:1`) are left out when names are compared. If two different parts carry
the same number in their names, the tool does not choose: it lists both and you pick one.

## Step 6. Put the saved guide in place

```powershell
npm run guide:place -- "$HOME\Downloads\rehearsal-standin.guide.2026-11-17.json"
```

It checks the guide against the model, exactly as the page does, and only then copies it to
`guides-private\rehearsal-standin\guide.json`:

```text
The guide for "rehearsal-standin" is now guides-private/rehearsal-standin/guide.json (a private model: it is not part of the public site).
It is never published. To look at it on this computer: npm run dev, then open http://localhost:8840/#/g/rehearsal-standin
```

Run with the same file again, it changes nothing and says `The guide for "rehearsal-standin" is
already this file. Nothing was changed.`

It never replaces a guide without being told. With a newer file it says:

```text
There is already a guide for "rehearsal-standin". Nothing was changed. Add --replace to put this one in its place; the old one is then kept as a dated copy.
Not placed.
```

To replace it, add `--replace`; the old one is kept in `guides-private\_replaced\`:

```powershell
npm run guide:place -- "$HOME\Downloads\rehearsal-standin.guide.2026-11-17 (1).json" --replace
```

```text
The guide that was there is kept as guides-private/_replaced/rehearsal-standin.guide.2026-11-17T23-49-05.json.
The guide for "rehearsal-standin" is now guides-private/rehearsal-standin/guide.json (a private model: it is not part of the public site).
It is never published. To look at it on this computer: npm run dev, then open http://localhost:8840/#/g/rehearsal-standin
```

A guide with a mistake is refused, with every problem in words and nothing changed, even with
`--replace`. For example, a step that names a part that is not in the model:

```powershell
npm run guide:place -- "$HOME\Downloads\rehearsal-standin.guide.2026-11-17 (2).json" --replace
```

```text
"case" names a part that is not in this model: standin-4u#0/no-such-part#0. The model may have been converted again since the instructions were written.
These instructions were written for exactly this model (the same CAD file), so the model has not changed: the instructions themselves need putting right. Open them in "Write the steps", fix what is listed above, and save the finished guide again.
Nothing was changed.
Not placed.
```

Once the guide is in place, delete the copy in Downloads: it holds the whole guide.

```powershell
Remove-Item "$HOME\Downloads\rehearsal-standin.guide.2026-11-17.json"
```

## Step 7. Check that nothing private can leak

Git must show the private folder as ignored (`!!`) and nothing else from it:

```powershell
git status --short --ignored guides-private
```

```text
!! guides-private/
```

The publish check builds the site and lists every file it would publish, without publishing. The
private guide must not be in the list (only `guides/standin-4u/...` and the page's own files):

```powershell
npm run deploy -- --dry
```

It ends with `Dry run: nothing was published.`

## Step 8. A teammate opens the guide: NOT SOLVED YET

Today the guide can only be opened on the computer that holds `guides-private`, through
`npm run dev`. There is **no** place yet where a teammate can open a private guide. It must be a
host that only the team can reach (a company web server or file share behind the company sign-in),
and the owner still has to choose it. Until then: do not put the guide on GitHub Pages, a personal
cloud drive or any public link to work around this.

## Where the files end up

| What | Where | In git? | Published? |
| --- | --- | --- | --- |
| The STEP file and its hints file | `guides-private\cad\` | no (ignored) | never |
| Meshes kept between runs | `.cache\convert\<code>\` | no (ignored) | never |
| The converted model (`model.glb`, `parts.json`, `_report.json`) | `guides-private\rehearsal-standin\` | no (ignored) | never |
| A failing report | `guides-private\rehearsal-standin\_report.failed.json` | no | never |
| The guide (`guide.json`) | `guides-private\rehearsal-standin\` | no | never |
| Guides that were replaced | `guides-private\_replaced\` | no | never |
| Drafts while writing | the browser on this computer (and any draft file you save) | no | never |

If you ever see a file `_writing.json` in a guide folder, a conversion was stopped at the very
moment it was swapping the files in. The dev server, `guide:place`, the bundle check and the
publish check refuse that folder until you convert again (Step 2), which removes it.

## When the CAD changes

The CAD file will be revised after the steps are written: a part is added or removed, renamed,
moved, a screw count changes. The page then **refuses to play** a guide written for the earlier
file, and says so in one sentence, because a step could otherwise show the wrong part. This section
is how you find out which steps still fit, and put right the ones that do not. Nothing in it changes
a guide by itself.

Every command here was run on a rehearsal: a revised stand-in (revision B, made by
`npm run standin -- --rev B`, seven changes listed at the top of `tools\standin\build_standin.py`),
converted as `rehearsal-revb`, against the guide of `rehearsal-standin`. For your own file:

| In the commands below | Put in instead |
| --- | --- |
| `guides-private\rehearsal-revb\standin-4u.revB.step` | where the revised STEP file is, in `guides-private\cad\` |
| `rehearsal-revb` | the folder of the new conversion |
| `rehearsal-standin` | the folder of the old conversion, the one the guide was written for |

### 1. Keep the old model, convert the new one beside it

The comparison needs the old `parts.json`. Converting into the same folder writes over it, so keep
the old folder first. (The rehearsal converted into a second folder instead, so this copy was not
needed there. The folder name with a dot is never served by the page.)

```powershell
Copy-Item guides-private\rehearsal-standin guides-private\rehearsal-standin.before -Recurse
```

Then convert the revised file with the same command as Step 2:

```powershell
npm run convert -- guides-private\rehearsal-revb\standin-4u.revB.step --id rehearsal-revb --out guides-private\rehearsal-revb
```

```text
read_ocp: 160 occurrences (145 parts), 36 unique part shapes, source units mm
Report for "rehearsal-revb": PASS WITH WARNINGS - usable, worth a look
...
Wrote model.glb, parts.json and _report.json to guides-private\rehearsal-revb
```

Read the report as in Step 3. A revision can bring new warnings.

### 2. What the page does now

Open <http://localhost:8840/#/g/rehearsal-revb> with the old guide beside the new model. The model
opens; the steps do not. Under "Guide check" it says:

```text
These steps were written for another conversion of this model (the CAD file has changed since), so they are not shown, because a picture could point at the wrong part: to see which steps still fit, run "npm run guide:rebind -- <this guide.json> --to <the folder of rehearsal-revb> --from <the folder of the old model>".
```

`guide:place` refuses such a guide with the same sentence.

### 3. Which steps still fit

```powershell
npm run guide:rebind -- guides-private\rehearsal-standin\guide.json --to guides-private\rehearsal-revb --from guides-private\rehearsal-standin
```

It prints what changed in the model, then one line for every step, then the parts fitted from the
start. The rehearsal printed (cut short):

```text
WHAT CHANGED IN THE MODEL
  Added (3):
    standin-4u#0/screw-40#0 (MS-0304-ZN_SCREW-M3X4)
    standin-4u#0/screw-41#0 (MS-0304-ZN_SCREW-M3X4)
    standin-4u#0/asset-label#0 (ASSET-LABEL)
  Removed (1):
    standin-4u#0/gpu-power-1#0 (CBL-PWEX-1040_CABLE-GPU-POWER) is gone
  Renamed (1):
    standin-4u#0/air-shroud#0 (AIR-SHROUD) is now called standin-4u#0/cpu-air-shroud#0 (same shape, same place)
  Moved (1):
    standin-4u#0/orientation-tab#0 (ORIENTATION-TAB) moved 10.0 mm
  Changed shape (2):
    standin-4u#0/chassis#0 (CHASSIS-TUB) changed shape (same place)
    standin-4u#0/lid#0 (TOP-LID) changed shape (same place)
  Names that now point at another part (2):
    standin-4u#0/m321r8ga0bb0-cqkzj-dimm-64gb#0 (...) now names the part that was standin-4u#0/m321r8ga0bb0-cqkzj-dimm-64gb#1: parts with the same name changed order in the file
    ...
  Count changed (2):
    MS-0304-ZN_SCREW-M3X4: 42 before, 44 now
    CBL-PWEX-1040_CABLE-GPU-POWER: 2 before, 1 now

THE STEPS
  Step 1 "Lower the mainboard onto its nine posts and screw it down": still fits.
  ...
  Step 5 "Push in the 16 memory modules": NEEDS YOU. Memory module ("memory"): ambiguous: same-named parts changed order in the file, and their numbers come from that order (...#0 is now where ...#1 was, ...#1 is now where ...#0 was). Which part each name means cannot be told; all of them are in this list, so it may still name the right parts.
  Step 9 "Fit the air cover over the processors and memory": still fits. ("air-cover": air-shroud#0 is now called cpu-air-shroud#0 (same shape, same place).)
  Step 10 "Lower the GPU board and plug in its two power cables": NEEDS YOU. GPU power cable ("gpu-power-cable-2") (a cable run: its route was drawn for the old model): standin-4u#0/gpu-power-1#0 (CBL-PWEX-1040_CABLE-GPU-POWER) is gone.
  Step 12 "Close the lid and fit its 16 screws": NEEDS YOU. Lid ("lid"): standin-4u#0/lid#0 (TOP-LID) changed shape (same place). Screw M3 x 4 mm ("lid-screws"): the count no longer matches: the new model has 18 of these holding TOP-LID (standin-4u#0/lid#0), the guide binds 16. New: screw-40#0, screw-41#0.
  ...

ALREADY FITTED FROM THE START
  Case ("case"): NEEDS YOU. standin-4u#0/chassis#0 (CHASSIS-TUB) changed shape (same place).
  Orange tab at the front left corner ("corner-tab"): NEEDS YOU. standin-4u#0/orientation-tab#0 (ORIENTATION-TAB) moved 10.0 mm.

NEW PARTS NO STEP NAMES (1): they will be shown as already fitted unless a step names them.
  standin-4u#0/asset-label#0 (ASSET-LABEL)

3 of 14 steps need you, and 2 of the parts fitted from the start. Nothing was changed. Open the guide in "Write the steps" to put them right.
```

It ends with exit code 0 when every step still fits, 1 when a step needs you, 2 when the command
was typed wrong. What the words mean:

- **still fits**: every part the step uses is in the same place with the same shape, the same name
  in the CAD file and the same part number. A part whose place in the file's tree was renamed (the
  words "is now called") still counts, when exactly one part of that shape, name and part number
  is in that place, before and now.
- **is gone**: the part is not in the new model. When it adds that a part, or 2 parts, "of the same
  shape now sit in its place", the part may only have been renamed, but the tool cannot be sure:
  a second body of the same shape is or was in the same place (a doubled body, which CAD files
  often have), or the part there has another name or part number.
- **moved**, **changed shape**: same name, but the picture and the way it goes in should be looked at.
- **has the same shape and place, but its name ... or part number changed**: probably the same part
  under a new label, or a different material or supplier. Yours to say.
- **Only the version number in the name changed**: some CAD programs put a version on the end of
  every name and raise it on each save ("Fan v6" becomes "Fan v7", and "Fan v6:1" becomes
  "Fan v7:1"). The converter leaves that ending out of the ids, so the ids stay the same, and a
  hints file written for the old file still works for the new one. A part whose name changed only
  in that ending, with the same shape, place and part number, still fits and does not need you.
  The report names such parts in this one line, so you can see them. A part that also moved or
  changed shape is not in that line: it is listed as moved or changed, and needs you. A group of
  parts whose name changed only in that ending (the whole product, say) gets a line like it. (A
  hints file made with an older converter may still have the ending in its ids. The report then
  says which ids it does not know. Where several real ids are just as close, its "did you mean"
  picks the one with the same number at the end, or says there are several close names; still,
  take the new ids from parts.json: convert once with `--hints none` to get it, so that no hints
  file is used, not even one beside the STEP file. A guide made then is carried over by
  guide:rebind with `--from`: its parts show as "is now called".)
- **what "the same shape" means**: the same number of triangles and corners and the same outer
  size, as the converter measured them. Two different parts can share all three (a left and a
  right bracket). The name and part number catch most of those; a look at the picture catches the
  rest, which is why "This step is right" is still yours to press.
- **ambiguous**: the name now points at another part of the same shape. Either parts with the
  same name (often parts with no name of their own) changed order in the file, and their numbers
  come from that order; or two parts with names of their own changed places.
- **the count no longer matches**: more screws now hold the same part than the step names. (Fewer
  shows as "is gone", sometimes with "ambiguous" when the remaining ones were numbered again.)

Without `--from` (when the old model was not kept) it can only say which parts are gone and which
counts changed; every other step then says "not compared", and needs you.

### 4. Write a copy to work on

The same command with `--write` and a new file name. It never writes over a file, and it never
writes a guide for a private model under `public\` (it looks at where the file would really be, so
a shortcut folder or an unusual way of writing the path does not get around it):

```powershell
npm run guide:rebind -- guides-private\rehearsal-standin\guide.json --to guides-private\rehearsal-revb --from guides-private\rehearsal-standin --write guides-private\rehearsal-revb\rehearsal-revb.guide.rebound.json
```

```text
Wrote E:\desktop\Documents\codingprojects\assembly-guide\guides-private\rehearsal-revb\rehearsal-revb.guide.rebound.json: a copy for the model "rehearsal-revb". 3 steps and 6 entries of the parts list are marked as needing you. The page will not play it until they are settled in "Write the steps".
The guide you gave was not changed.
```

In the copy, only what "still fits" (as defined above) is kept as it was; a part whose place in the
tree was renamed gets its new name. Everything else is marked, and left pointing where it pointed.
The page and `guide:place` refuse the copy until the marks are settled. Do not edit the marks by
hand: a copy whose marks do not agree with each other is refused too, and you make a fresh one
with the same command.

```powershell
npm run guide:place -- guides-private\rehearsal-revb\rehearsal-revb.guide.rebound.json
```

```text
After the CAD changed, guide:rebind marked 9 places in these instructions as needing the author, so the steps are not shown yet: open this guide in "Write the steps", put right what is marked, and save the finished guide.
Nothing was changed.
Not placed.
```

### 5. Put it right in "Write the steps", then place it

Open <http://localhost:8840/#/g/rehearsal-revb/write>, and under "Open a draft file, or a finished
guide file, to carry on" choose the copy. It opens with every word as it was, and the marked rows
open again. "To do" starts with:

```text
The model was converted again since this draft was started. 6 rows no longer find the same parts and need you again, in what arrives fitted, step 5 "Push in the 16 memory modules", step 10 "Lower the GPU board and plug in its two power cables", step 12 "Close the lid and fit its 16 screws". Every word you wrote is kept.
```

Settle each row (choose the part again, change the count, or leave a row out), check the step
text still says the right thing (step 10 still says "two power cables"), and use "Save the finished
guide". Then place the saved file as in Step 6, with `--replace`.

(In the rehearsal the copy was opened and the list above was seen; the rows were not settled and no
finished guide was saved.)

A **draft** (unfinished steps) saved in "Write the steps" before the CAD changed belongs to the
guide name it was started under. It carries on only when the revised model is converted under
that **same name** (keep a copy of the old folder first, as in section 1): open it as usual, and
the rows whose parts are gone, moved, renamed, swapped or changed in count are opened again, and
the list says in which steps. Under a new name, as in this rehearsal (`rehearsal-revb`), the page
says "This draft is for "rehearsal-standin". This model is "rehearsal-revb". Open that model
first." In that case finish the draft against the old model, save the finished guide, and use
`guide:rebind` on it.

## What the first real file taught

The first real CAD file from outside the project (an enclosure of 36 parts) showed these things.

- A part drawn as two bodies in one CAD part is handled: it is seen as one solid part.
- Sub-assemblies screwed together from the inside (fans under a cover) show as "boxed in", and
  the report suggests the set. Try it as described under "When the report says parts are boxed in".
- The front side is not in the file. Set it by hand with `--front` and check the FRONT label.
- The version endings some CAD programs add to every name ("v7") do not change the ids.
- Part numbers written inside the CAD names are found when instruction files are read.
- A CAD file that gives every part the same grey is drawn all in that grey: the colours come from
  the CAD file. To get other colours, set them in CAD and convert again.
- Faces the converter could not draw are reported, with the part they belong to. Look at that part.

## Known limits of the blow-up

The converter works out on its own which way each part comes out. It is wrong in these known
cases. Each one shows in the picture: blow the model apart in Step 4 and look.

- **A screw whose thread is drawn right through two parts that lie on each other.** The upper part
  then looks as if it is in the screw's way, so one of them is reported as boxed in and is lifted
  straight up in the blow-up, sometimes through the other. If the parts are put together first
  and fitted as one piece, name them and the screw as one set under `units` in the hints file and
  convert again: they then come off together.

- **A cable that runs under a board and also plugs into it, when the board is screwed down.** The
  cable comes out before the board, straight up through it. (Without screws the two come out
  together, which is right.) The hints file can put it right: name the board and the cable as one
  piece under `units`, for example `["<board id>", "<cable id>"]`. They then come out together
  (tried on a small test model, `tools\convert\knownLimits.test.mjs`).
- **A part that leaves sideways past a screw that stands in it.** In the stand-in's small test
  model ("spike"), a bracket slides out to the front through the screw that holds it, because that
  screw cannot come up while the bracket is over it. Tying the two together as one piece under
  `units` in the hints file should make them come out together (not tried). Or ask for the screw
  to be modelled in its hole.
- **A lid with deep side walls** is not seen as a lid, and gets less room above what it covers.
  Nothing to do in the hints file; the picture is still right, only tighter.
- **Two thin bars that cross** can be missed when neither has a corner in the other's way.

Fixed in this milestone (no action needed): a large flat circuit board was sometimes taken for a
lid and given extra room above it; and the bundle check now also refuses a screw that names a
"host" part it does not touch.
