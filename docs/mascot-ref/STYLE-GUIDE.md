# Rabbit Tech mascot - style guide

Short reusable brief for ANY rabbit-tech-styled art or animation: OS3Thing /
Car Thing, CategoryHopper, RNGesus, new projects. Reference pack lives in this
folder (shared copy: `C:\Users\nonmi\OS3\reference\rabbit-tech-mascot\`).
Reference use only - see Licensing at the bottom.

## 1. Shape (head-only mascot)

- Head only: no body, no limbs. Two blade ears + a rounded wedge/box head, wider
  at the bottom, flat-ish lower edge.
- Proportions from the canonical mark (rabbit-favicon.png, 486x655 px): width:height
  about 0.74. Ears take the top ~40% of the height, head the lower ~56%.
- Left ear leans out (up-left); right ear is near upright and joins the head's
  right side. Ears are simple rounded-corner blades and may flick/tilt in animation.
- Face is drawn with strokes, not filled shapes: canonical mark is slash at the left
  edge + X eye + arc eye (arc is the heaviest stroke). No nose, no mouth.
- Sticker examples widen the face vocabulary: X, arc/closed, wink, dot, dash,
  spiral, plus eye; still one pair of eye marks, no mouth. The slash+X+arc mark
  stays the canonical logo version; small sizes may use the simplified dot+plus
  face (official r-cade dialog precedent).
- Face strokes and outline: about 6-8% of mark width in the 1080 mark; thick,
  rounded joins/caps.

## 2. Line, fill, colour

- Layers from inside out: flat cream fill -> black line -> thick white outer
  keyline -> (black or project background). Reads as one die-cut sticker.
- Base: cream `#EBE8E2` (GIFs sample `#EBE7DF`), black `#000000`, white keyline
  `#FEFEFE`. Alternate canonical form: pure white mark on black circle (favicon).
- Flat fills only. Detail is black linework (bands, seams, grids, rings), not shading.
- Accent colour is a PLACEHOLDER. The orange in Dolac's GIFs (`#FF4D06` brand /
  `~#FC4C09` in the GIFs) only marks WHERE an accent goes. Use the project's own
  accent instead: CategoryHopper Twitch Violet `#9146FF`, the active RNGesus theme,
  the OS3Thing accent, etc. Never assume orange.
- Accent goes on the accessory or a single feature of it: hat band, goggles frame,
  beanie, scarf stripes, cap, visor stripe, whole accessory when the accessory is
  the accent. The rabbit itself is never filled with the accent.

## 3. Accessories

- From the four GIFs: hats (cowboy, top hat, bucket, witch, beret, cloud, hard hat,
  fez, party cone, crown, baseball cap, knit beanie, netted sun hat), bandanas and
  scarves, headphones (single earcup + boom mic, over-ear, antenna), VR/tech
  headsets, binocular headset, goggles/glasses/sunglasses/shutter shades/3D glasses/
  visor/snorkel mask/eye mask + bow tie, halo ring, pencil behind ear, sprout.
- Reuse rule: these accessories CAN be reused, as reference and as art to draw from
  or use directly. They are a starting vocabulary, NOT the only accessory options -
  invent new accessories, poses and combinations in the same style.
- Placement: the accessory sits on the head and hugs the silhouette. Hats sit low
  on the head with the ears poking out in front/through. Bands wrap the head;
  headset cups sit at eye-band height on the side of the head. Strap/band runs
  behind the ears.
- Ears are never covered. A whole-character swap (e.g. the lobster home-screen
  skin) is the only exception and is a different mode, not an accessory.
- The accessory shares the rabbit's black line weight and is enclosed by the same
  white outer keyline, so rabbit + accessory form one sticker. No floating props.
- The headset cup (support.png) is a dark disc with a light ring, centred about
  (0.93, 0.64) of the mark box, ~0.28 of mark width; headband arcs over the crest
  at ~(0.55, 0.30) behind both ears.

## 4. Animation

- The supplied GIFs are 60 frames @ 40 ms (2.4 s loop), nine stickers on one
  512x512 black canvas. Motion is an idle: gentle head bob/tilt plus ear flicks
  or twitches; the sticker stays anchored, the face stays fixed per sticker.
- Keep loops short and calm; no squash-and-stretch cartooning, no scene change.
- Small screens: simplified dot + plus face is acceptable; keep the silhouette,
  outlines and keyline intact.

## 5. Avoid

- Gradients, glow, drop shadows, 3D, or emoji-style faces; round cartoon eyes;
  changing the eye marks to circles.
- Accent fill on the rabbit's head or ears; assuming the accent must be orange.
- Accessories covering the ears; props floating beside or off the head.
- Custom props that do not touch or wrap the head geometry.
- Treating the GIF accessories as a closed set - create new ones in the same style.

## 6. Licensing / attribution

- The rabbit mascot and the supplied GIF stickers are rabbit inc.'s own art
  (Dolac supplied the GIFs). Reference use only. Do not claim the mascot or the
  GIFs as ours, do not sell them, and do not state or imply official endorsement
  by rabbit. Credit "rabbit" / rabbit inc. as the origin of the character.
- Art derived in this style is unofficial rabbit-tech-styled work.

## 7. Per-project state (2026-12-21)

- OS3Thing (`projects\carthing-portrait\ui\`): current inline SVG mascot was drawn
  from the earlier research pack and has NOT been redrawn from these GIFs. A redraw
  or accessory work is a separate lane.
- CategoryHopper: untouched. This task only files the reference.
- RNGesus and other projects: untouched; point any art lane at this folder.

## 8. Files in this pack

- `rabbit_r1_stickers_animated.gif`, `rabbit_r1_playful_animated.gif`,
  `rabbit_r1_tech_animated.gif`, `rabbit_r1_pack1_animated.gif` - the four supplied
  mascot sticker GIFs (byte-identical to Dolac's attachments).
- `rabbit-favicon.png`, `rabbit-og-support-headset*.png` - canonical mark geometry
  and the official headset accessory.
- `README.md` - file-by-file index; `REPORT.md` - full research write-up.
