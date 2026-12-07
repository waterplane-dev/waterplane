# images

### R-images-001 · shipped
Tapping an image opens view mode with horizontal swipe navigation and a button to switch to mark/annotation mode; annotation tools (including line drawing and a text marker tool) are available when an image is clicked, images can be enlarged, and the annotation editor also launches from the attach-image button.
- asked: 2026-09-11
- shipped: 664187d, 542d758, 8fbe9f1

### R-images-002 · shipped
Placed annotation objects can be moved after placement, via relative drag.
- shipped: bc83b7f

### R-images-003 · shipped
Image annotations with typed text include the full text and its position coordinates in the prompt metadata, optimized to reduce token usage while improving AI understanding.
- asked: 2026-09-13
- shipped: 8fbe9f1

### R-images-004 · shipped
Annotation editor's keyboard does not open by default when starting an annotation, and the image stays full screen (without needing to zoom) once the keyboard closes.
- asked: 2026-09-11
- shipped: c74402f

### R-images-005 · shipped
Annotation color picker displays as a single dot that opens full color selection on tap, and the undo button is positioned first in the annotation toolbar.
- asked: 2026-09-11
- shipped: c74402f

### R-images-006 · shipped
Assessment results display referenced images inline and clickable.
- asked: 2026-09-18
- shipped: 4ea4a5b

### R-images-007 · shipped
Annotation marks can start beside the image (outside its bounds), and any overhang past the image edge is cut before sending.
- asked: 2026-09-19
- shipped: bde48c5

### R-images-008 · shipped
Mobile image annotation avoids finger obscuring small objects being repositioned, via a movable stick control with a move/resize mode toggle and a button to reposition the stick relative to the object.
- asked: 2026-09-21, 2026-09-21, 2026-09-21
- shipped: bc83b7f, 2bb41d4

### R-images-009 · shipped
The annotator offers knob mode as an option: move, size and turn knobs on strings (adult-sized), every mark turnable except the highlight band; an arrow or line instead gets a knob on each end that drags that end freely (no turn knob), and whether knobs are on is remembered across devices.
- asked: 2026-09-24
- shipped: 2bb41d4, 2bac688

### R-images-010 · shipped
The image editor's tip banner has an x button that dismisses it to free up screen space.
- asked: 2026-10-06
- shipped: d06313ef

### R-images-011 · shipped
Image annotation offers an option to run OCR on the whole image on the backend and send only the extracted text, which the user can review and edit before it is sent.
- asked: 2026-10-07
- shipped: f1e91658


### R-images-012 · shipped
The highlighter only points: a highlighted band is not read by the desktop or by any cloud model, so a highlight costs nothing. The agent reads the picture itself; words a person types onto a band are still quoted with it. (The whole-picture "text only" read of R-images-011 is a different, on-desktop, free path and stays.)
- asked: 2026-10-18 (owner: "I don't want to waste money with Gemini calls on this feature"; "don't involve the Mac or a backend for this one piece. Either it's all on the phone or we just skip it — then the model does it anyway")
- shipped: the highlighter's Gemini reader (`readtext.ts`, `POST /api/host/readtext`) removed; `annotator/annRead.ts` keeps only typed words
### R-images-013 · shipped
Pasting a single image with Ctrl+V produces exactly one attachment, not two.
- asked: 2026-10-17
- shipped: a37bbb9a, 4aed6032

### R-images-014 · requested
Enlarged images opened from the strip can be swiped on the phone and navigated with left/right buttons on the desktop.
- asked: 2026-10-20


### R-images-015 · shipped
An optional "text in marks" extension, off until the person enables it in the plugin list, reads the words under a highlight, box or circle ON THE PHONE (no desktop, no cloud call — R-images-012 still holds) in English and German, and works in the plain web browser as well as the APK. Enabling it downloads its reader once from the person's own desktop and keeps it for offline use; disabling offers to delete it. The words show under the image as soon as the mark is drawn, editable and removable before sending, and ride in the note as `around "…"`; a read that fails or is not ready when sent is left out, never guessed. An area's note gives its box (`x a-b%, y c-d%`) without a position word.
- asked: 2026-10-24 (session b550cf2c: "It must also work in the web browser for non APK users"; "Can we put this into an optional plugin/extension that user can install / enable as they like"; chose: assets downloaded on enable, English and German)
- shipped: be83cad9, 0932e5de, 222b8bbb, a7ad86a6
### R-images-016 · shipped
Combined images keep their full resolution: each panel uploads at the chosen width, not the whole collage capped at the upload width.
- asked: 2026-10-25
- shipped: c8ffd794

### R-images-017 · shipped
On a desktop browser the web app offers a screenshot button that captures any window or the full screen, including windows outside the browser, and attaches the image as if Ctrl+V had been pressed. On Android the workflow may differ.
- asked: 2026-11-02
- shipped: 82e2fc32


### R-images-018 · shipped
In the image annotator a two-finger gesture pans and zooms and never places a mark, even when one finger lands on the toolbar, the bar under the picture or anywhere off the picture.
- asked: 2026-11-20 (session 7d8630ec: "I must be able to scroll the screen with a 2 finger gesture - that kind of works at the moment but it also always places annotations I don't want to place"), 2026-11-20
- shipped: the commit naming R-images-018

### R-images-019 · shipped
Images zoom with pinch, mouse wheel, trackpad pinch and zoom buttons, including double-tap zoom at the tapped point and the git before/after pictures.
- asked: 2026-11-21, 2026-11-21
- shipped: 1cdb9ebc9, e1749336a

### R-images-020 · shipped
Combining images finishes quickly: the full-size render starts while the preview is on screen and the tap reuses it.
- asked: 2026-11-22
- shipped: a53b73cd6


### R-images-021 · superseded
The X on a session's new-files strip asks how long to hide it: clear these files only, this session, every session of this repo, or everywhere; Back answers cancel. Settings › Look and feel › new files strip: show again says what is hidden and brings it back.
- asked: 2026-12-01 (session a7dd78cc: "if the user does x this ask if he wants to permanently for all sessions in any repo close it and not see it again, or for this one session in this repo... some meaningful options and option in the settings menu to reset this")
- shipped: the commit naming R-images-021
- superseded-by: R-images-025
### R-images-022 · requested
All images in the inbox are displayed with proper, consistent spacing.
- asked: 2026-11-27

### R-images-023 · requested
Tapping the picture button opens the image picker and does not also trigger the back button.
- asked: 2026-11-28

### R-images-024 · requested
The camera button takes a photo and adds it to the message.
- asked: 2026-11-28

### R-images-025 · shipped
The new-files strip has no question on hide: its hide button folds it into the counted hidden-strips button in the terminal's corner group like every other strip, a ghost of the strip visibly flies there and the button pulses, the first hide on a phone explains once in a dialog where hidden strips go and how they come back, and a new file brings the strip back by itself. Hides set under R-images-021 stay honoured and Settings still undoes them.
- asked: 2026-12-03 (session 380a2665: "replace this options dialogue with a new default that always happens and should have a visualization to see where it goes and a one time information dialogue for this")
- shipped: the commit naming R-images-025

### R-images-026 · shipped
On a short phone screen (about 640 px or less, also at the largest text size) the "Mark & send image" sheet always shows the picture: its box keeps at least 40% of the screen height and half its width, the tool rail never takes more than 40% of the width, the one-line hint steps aside, and whatever still does not fit scrolls under the picture. Tall and wide layouts are unchanged.
- asked: 2026-12-05 (owner's screenshot, iPhone mini in Safari: tools in a column, no picture, send buttons below)
- shipped: the commit naming R-images-026; journey `annot-small`

### R-images-027 · shipped
When the "Mark & send image" tools run down the left of the picture they are one column, never two, and when there are more tools than fit the screen's height that column scrolls up and down on its own, beside the picture.
- asked: 2026-12-07 (owner's screenshot of the annotator: "why do I have 2 columns for the tools here, when it would fit into 1. Also make it vertically scrollable")
- shipped: the commit naming R-images-027; journey `annot-small`

### R-images-028 · shipped
Tapping a picture's thumbnail above a session's compose box opens "Mark & send image" on that picture straight away, so a picture already in the draft, or one that came back with an old prompt, can be marked again in one tap. The marked copy is added to the draft like any other marked picture. A picture that only exists on this phone (an upload still waiting, or one kept after it failed) opens the same way. Elsewhere (queue rows, notes, the send sheet) a tap still opens the viewer.
- asked: 2026-12-07 (owner: "if I in a conversation do tap an already added or old image from the history list it [should go] to the annotation feature again so I can annotate it still or again"; picked "tap opens the annotator directly")
- shipped: the commit naming R-images-028; journey `attach-mark`
