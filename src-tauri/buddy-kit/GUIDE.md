# Make your own Studybell buddy

Your buddy keeps you company in Studybell: on the home screen, on reminders, on the lock screen and on your desktop while you study. This kit helps you make one from a photo or an idea, using an AI image generator (ChatGPT, Gemini, or any tool that can edit an image you give it).

**Missy**, the buddy that comes with Studybell, was made exactly this way: one character sheet, then one ChatGPT image per action, cleaned up with this script. Her character sheet and `buddy.json` are in the kit as an example.

**What's in the kit**

| File | What it's for |
|---|---|
| `GUIDE.md` | This guide, with every prompt you need |
| `make_strips.py` | Cleans up the generated images and writes `buddy.json` for you |
| `buddy.json` | Missy's `buddy.json`: a complete example of the file Studybell imports (30 actions) |
| `missy-character.png` | Missy's character sheet, the reference all her actions were generated from |

**The short version**

1. Generate the character once (Step 1).
2. Generate one image per action, each a row of frames on a magenta background (Step 2). Start with the five essentials.
3. Save them in one folder as `idle.png`, `wave.png`, …
4. Run `python make_strips.py <folder> --name "Your Buddy"` (Step 3).
5. In Studybell: **Settings → Buddy → Import sheet (buddy.json)** and pick the `buddy.json` it made.

---

## Step 1: Design the character

Attach a photo (of you, a pet, a drawing, anything) and paste the prompt below. You can also describe a character instead of attaching a photo.

```text
Turn the subject in this photo into a cute pixel-art desktop pet character.

Style: 32×32 pixel sprite, chunky square pixels scaled up with hard edges (no blur, no anti-aliasing), 1-pixel dark outline, limited palette of about 12 flat colors, no gradients. Chibi proportions: big head (about half the body), small body, short arms and legs. Keep their recognizable features: hair style and color, skin tone, glasses or beard if any, and their usual clothing colors.

Show the character twice, side by side: (1) facing right in a 3/4 side view, (2) facing the viewer. Full body, standing, neutral friendly expression.

Background: flat solid magenta #FF00FF everywhere. No checkerboard, no shadow, no ground, no text.
```

Regenerate until you love it, then save the facing-right version as `character.png`. That's the reference for everything else.

## Step 2: Generate the actions

Stay in the **same chat** and **attach `character.png` every time**. Each prompt below is complete; paste one per message and save the result as `<action>.png` (the name in the heading).

Every prompt shares these rules, so the clean-up script can do its job:

- one row of frames with wide gaps between them,
- the same character size and the same ground line in every frame,
- a flat magenta `#FF00FF` background with no checkerboard (it gets removed), and
- no text, borders or shadows.

**Tips**

- Start with **idle, focus, wave, timesup and cheer**. That's enough to see your buddy everywhere. Anything missing falls back to the closest action you have, and finally to idle.
- If one frame comes out off-model, ask: *"Redo frame 3 only, matching frames 1, 2 and 4 exactly."*
- If the chat drifts (outfit changes, the face changes), attach `character.png` again and say *"Use this exact character."*

### Where each action shows up

| Action | Frames | When Studybell plays it |
|---|---|---|
| idle | 4 | Default, everywhere |
| focus | 4 | During a study session |
| wave | 4 | Saying hello, reminder pop-ups |
| timesup | 6 | The daily "time to learn" reminder |
| write | 4 | Writing today's notes |
| stretch | 4 | A break every 25 minutes of focus |
| coffee | 4 | Snoozing a reminder |
| point | 4 | First run: pointing at what to click |
| covereyes | 4 | Lock screen, while you type your PIN |
| cheer | 4 | Doing well |
| curious | 4 | Questions, previews |
| worried | 4 | A few items behind |
| angry | 4 | Far behind plan |
| sleep | 4 | Resting |
| giggle | 4 | Ticking off a chapter or task |
| laugh | 6 | Finishing a course, streak milestones |
| clap | 4 | Finishing everything this week, "All caught up" |
| thumbsup | 4 | Saving a session, "Great work today" |
| trophy | 4 | Earning a certificate, finishing the plan |
| sad | 4 | A streak ended, skipping today |
| peek | 8 | Desktop roaming: peeks in from the screen edge, waves, steps out |
| talk, walk, run, turn, sit, jump, fall, land, dragged | 2–6 | Desktop roaming |

### Essentials

**idle (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: IDLE. Standing relaxed with a gentle breathing motion: the body bobs down 1 pixel in frames 2 and 3. Eyes closed in frame 3 (a blink), open in the others.
```

**focus (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: STUDYING. Sitting on the ground, reading a small open book held in both hands, focused expression. Frame 1: reading. Frame 2: eyes moved along the page. Frame 3: reading. Frame 4: turning a page.
```

**wave (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: WAVING HELLO. Smiling, looking toward the viewer. One arm raised above the shoulder and waving: hand tilted left in frame 1, upright in frame 2, tilted right in frame 3, upright in frame 4. The rest of the body stays still.
```

**timesup (6 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 6 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: "IT'S TIME!" — impatient but friendly. The character wears a small wristwatch on the left wrist. Frames 1–3: tapping the watch with one finger, looking at the viewer with raised eyebrows, while the front foot taps the ground (foot lifted in frame 2). Frames 4–6: holding the watch up toward the viewer, pointing at it, playful pout; a small yellow "!" above the head in frames 5–6. Loops smoothly back to frame 1.
```

**write (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: WRITING NOTES. Sitting on the ground with a small open notebook on the lap, writing with a pencil, focused little smile. The pencil moves left to right across frames 1–3. Frame 4: pencil tapped on the chin, thinking.
```

**stretch (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: STRETCH BREAK. Frame 1: standing, arms going up. Frame 2: arms fully stretched overhead, on tiptoes, eyes closed, relaxed smile. Frame 3: leaning slightly to one side, still stretching. Frame 4: arms coming down, refreshed smile.
```

**coffee (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: SHORT BREAK WITH COFFEE. Standing, holding a small mug with both hands, little curls of steam rising. Frame 1: blowing on the mug. Frame 2: sipping, eyes closed. Frame 3: content sigh, mug lowered. Frame 4: same as frame 1 with the steam in a different place.
```

**point (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: POINTING TO THE RIGHT, helpful. Smiling at the viewer, one arm stretched out pointing to the right. The pointing hand bobs: arm slightly higher in frames 2 and 4. Small yellow motion lines near the fingertip in frames 2 and 4.
```

**covereyes (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing the viewer. Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: NOT PEEKING (cute privacy pose). Both hands covering the eyes, a small smile, slight blush. Frames 1–2: hands fully over the eyes, head bobbing slightly. Frame 3: one finger parted to peek with one eye. Frame 4: quickly covered again, giggling.
```

### Moods and reactions

**cheer (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: CELEBRATING. Big open smile, both arms raised up. Frame 1: arms going up. Frames 2–3: small hop with feet off the ground and small yellow sparkle pixels around the head. Frame 4: landed, arms still up.
```

**curious (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: CURIOUS. One hand on chin, eyebrows raised. Frame 1: head straight. Frame 2: head tilting to one side. Frames 3–4: head tilted, with a small pixel question mark floating above the head (slightly higher in frame 4).
```

**worried (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: WORRIED. Eyebrows raised in the middle, small wobbly frown, hands held together near the chest, a small blue sweat drop on the forehead. A nervous shuffle: body shifts 1 pixel left in frame 2 and 1 pixel right in frame 4.
```

**angry (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: ANNOYED (cute, not scary). Frowning, arms crossed, a small red cross-shaped anger mark above the head. Foot tapping: front foot lifted in frames 2 and 4, down in frames 1 and 3.
```

**sleep (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: SLEEPING. Sitting on the ground, eyes closed, head nodding forward slowly (lowest in frame 3). Small white "z" letters float up above the head, rising and getting slightly bigger from frame 1 to frame 4.
```

**giggle (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: GIGGLING, shy and cute. One hand covering the mouth, eyes squeezed into happy upside-down "U" shapes, small pink blush on the cheeks. Shoulders shake with the giggle: body 1 pixel higher in frames 2 and 4. Small sparkles (no letters) near the head in frames 2–3.
```

**laugh (6 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 6 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame. Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: LAUGHING TOO HARD, rolling on the floor. Lying on the back on the ground line, holding the belly with both hands, mouth wide open, eyes squeezed shut, small blue tear drops flying out from the corners of the eyes. Legs kick in the air. Frame 1: lying flat, laughing. Frame 2: rolled slightly to the left, legs up. Frame 3: back flat, tears flying. Frame 4: rolled slightly to the right, legs kicking. Frame 5: back flat, one hand slapping the floor. Frame 6: like frame 1, so it loops smoothly.
```

**clap (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: CLAPPING, proud and happy. Big smile, eyes happy. Frame 1: hands apart in front of the chest. Frame 2: hands together (clap) with tiny yellow impact lines between them. Frame 3: hands apart. Frame 4: hands together again with impact lines.
```

**thumbsup (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: THUMBS UP, confident. Frame 1: arm coming up. Frame 2: thumbs up held out toward the viewer, big smile. Frame 3: same pose with a wink and a small yellow sparkle by the thumb. Frame 4: same as frame 2.
```

**trophy (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: HOLDING UP A GOLD TROPHY, proud. Frame 1: holding a small gold trophy at chest height. Frame 2: lifting it above the head with both hands, huge smile. Frame 3: same pose with yellow sparkles around the trophy. Frame 4: hugging the trophy, eyes closed, happy.
```

**sad (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: A LITTLE SAD (gentle, still cute). Shoulders slumped, small pout, eyes looking down, hands behind the back. Frame 2: a sigh, shoulders drop 1 pixel. Frame 3: kicks the ground lightly with one foot. Frame 4: looks up at the viewer with a small hopeful smile.
```

### Desktop roaming

**talk (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: TALKING, friendly. Standing, mouth open in frames 1 and 3 and closed in frames 2 and 4. One hand gestures: raised a little in frames 2 and 3.
```

**walk (6 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 6 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: WALK CYCLE facing right, walking in place (no forward movement). Arms swing opposite to legs. Frame 1: right foot forward. Frame 2: passing pose, body 1 pixel higher. Frame 3: feet together. Frame 4: left foot forward. Frame 5: passing pose, body 1 pixel higher. Frame 6: feet together. Must loop smoothly from frame 6 back to frame 1.
```

**run (6 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 6 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: RUN CYCLE facing right, running in place (no forward movement). Body leaning forward, arms pumping, big strides, determined face. Both feet off the ground in frames 2 and 5. Must loop smoothly from frame 6 back to frame 1.
```

**turn (3 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 3 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame. Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: TURNING AROUND while standing. Frame 1: facing right (3/4 side view). Frame 2: facing the viewer. Frame 3: facing left (3/4 side view, a mirror of frame 1).
```

**sit (2 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 2 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: SITTING and resting on the ground, legs stretched out, hands resting beside the body, content smile. Frame 2: body sways 1 pixel and the eyes blink.
```

**jump (4 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 4 frames, evenly spaced with wide gaps. Same character size in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: JUMP, happy. Frame 1: crouching down, ready. Frame 2: springing up, legs straight. Frame 3: highest point, feet well above the ground line, arms up. Frame 4: coming down, about to land.
```

**fall (2 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 2 frames, evenly spaced with wide gaps. Same character size in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: FALLING through the air. Surprised face with an open mouth, hair blown upward, arms and legs flailing. Frame 1: arms up, legs apart. Frame 2: arms out to the sides, legs together.
```

**land (3 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 3 frames, evenly spaced with wide gaps. Same character size and same ground line in every frame, facing right (3/4 side view). Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: LANDING after a fall. Frame 1: feet just touching down, arms up. Frame 2: deep squash crouch, body squished down and slightly wider, eyes squeezed shut. Frame 3: standing back up, a little dizzy smile.
```

**dragged (3 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size. Draw a sprite animation strip: ONE horizontal row of 3 frames, evenly spaced with wide gaps. Same character size in every frame, facing the viewer. Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: BEING PICKED UP by the back of the collar (no hand visible, the collar is pulled up). Dangling in the air, arms hanging, embarrassed or annoyed face. Legs swing: tilted left in frame 1, straight down in frame 2, tilted right in frame 3.
```

**peek (8 frames)**
```text
Use the attached character exactly: same design, colors, proportions and pixel size, drawn at the SAME scale as the full-body standing sprites (not a close-up). Draw a sprite animation strip: ONE horizontal row of 8 frames, evenly spaced with wide gaps. Pixel art: chunky square pixels, hard edges, 1-pixel dark outline, flat colors, no blur. Background: flat solid magenta #FF00FF. No checkerboard, shadows, ground line, borders, numbers or text. Landscape image.

Action: PEEK, WAVE, STEP OUT, from behind a tall wall on the left. The wall is the LEFT edge of each frame: whatever is behind it is hidden by a straight VERTICAL cut at exactly the same position in every frame. Nothing is ever cut horizontally: the visible part of the character always runs from the top of the head down to the feet, and the feet stand on the SAME ground line in every frame. The head is the same size and at the same height in every frame. Facing right.

Frames 1–2 (peek): leaning out sideways from behind the wall. Frame 1: only one eye, a bit of hair and the edge of one shoe are visible past the wall. Frame 2: half of the face and half of the body are visible, curious.
Frames 3–4 (wave): half of the body is still behind the wall, big smile; frame 3 the free hand is raised palm out, frame 4 the hand tilts in a small wave with tiny yellow wave lines.
Frames 5–7 (step out): stepping out from behind the wall to the right, a little more of the body visible each frame: frame 5 one leg steps out, frame 6 most of the body is out, frame 7 only the back heel is still behind the wall.
Frame 8 (stand): fully out in front of the wall, nothing cut off, in the same relaxed standing pose as the idle sprite, smiling.
```

## Step 3: Clean up the images

You need Python 3 once:

```text
pip install pillow numpy scipy
python make_strips.py path/to/your/folder --name "Your Buddy"
```

The script:

1. removes the magenta background,
2. finds each frame,
3. scales every action the same, based on `idle`,
4. lines the frames up on one ground line (jumps keep their height), and
5. writes `strip-<action>.png` for each action, plus `buddy.json` and `preview.png`.

Open **`preview.png`** and check. The **blue line** is the top of idle's head and the **red line** is idle's feet, so in standing poses the head should touch the blue line.

- **One action looks bigger or smaller than the rest** (the head pokes above the blue line, or the face looks bigger or smaller than in idle): image generators sometimes draw a pose at a different size. Open `make_strips.py`, add it to `SCALE_FIX` (for example `{"laugh": 1.5, "sit": 0.8}`), and run the script again.
- **"found 3 frames, expected 4":** two frames touch, or a sparkle floats far away. Regenerate that action with wider gaps.
- **A frame is cut off at the edge:** give that action a `SCALE_FIX` below 1.
- **The peek looks too big or too small:** image generators often draw it as a close-up. Compare the face with idle's and set a `SCALE_FIX` for `peek` (for example `0.75`). The script lines up the last frame (standing) exactly like idle and keeps the wall edge in place for the others.

## Step 4: Import into Studybell

**Settings → Buddy → Import sheet (buddy.json)**, then pick the `buddy.json` in your folder. Click **Use** on your buddy. Done!

To change it later, click **Edit** on your buddy. You can replace any action's strip, change its speed (fps) or looping, or add an action you skipped.

## Making strips by hand (no script)

You can use any pixel-art or image editor instead of the script.

- A **strip** is one PNG per action, with frames side by side in a single row on a **transparent** background.
- Every frame of every action must have the **same size**. 128–256 px squares work well.
- Keep the character in the same spot in every frame and on the same ground line, so it doesn't jitter.
- In Studybell, click **New buddy from strips**, then **Upload strip** for each action. Square frames are counted automatically; otherwise type the frame count first.

## The buddy.json format

`buddy.json` names your buddy and lists each action's image, frames and speed. The example in this kit is Missy's, with all 30 actions; yours only needs the ones you have.

```json
{
  "name": "Missy",
  "frame": { "width": 192, "height": 192 },
  "animations": {
    "idle": { "file": "strip-idle.png", "row": 0, "frames": 4, "fps": 5, "loop": true },
    "wave": { "file": "strip-wave.png", "row": 0, "frames": 4, "fps": 8, "loop": true }
  }
}
```

- `frame` is the size of one frame in pixels (every action uses the same size).
- `file` is a PNG next to `buddy.json`.
- `row` lets several actions share one big sheet: row 0 is the top row.
- `frames` is how many frames are in that row.
- `fps` is speed (1–60).
- `loop` says whether the animation repeats or stops on its last frame.
- `edge` (peek only, optional) is where the wall is in the frame, in pixels from the left. Studybell lines it up with the edge of your screen; the script fills it in for you.

Only `idle` is required.
