export const STICKMAN_ART = "Flat 2D hand-drawn stickman explainer cartoon. Each person has a round white head, two dot eyes, a tiny mouth and thin black stick arms and legs. Props, scenery, sky and ground share the same bold black outlines, with solid flat color fills and simple shapes. Mood comes from posture, eyebrows and flat colors.";

export function isStickmanStyle(style) {
  return style === "stickman-animation" || style === "ancient-rome" || style === "ancient-human";
}

export function usesLockedCastReferences(style) {
  return style === "ancient-rome" || style === "ancient-human";
}

export const ANCIENT_HUMAN_ART = "Flat 2D stick-figure ink drawing. Each person is a round white head with two dot eyes and one ink mouth, on a single straight black body line with thin one-line arms and legs, bent at the elbows and knees for poses. Hands are solid black dots, feet are tiny ticks, and a grip is a small two-prong mark. Clothing is one small flat hide patch on the body line, in the cast's colors, so the stick limbs stay visible to the torso. Scenery is flat stone grey, beige, moss green and pale blue by day or blue-grey at night, with small orange flames as the only orange. Diagrams sit on pure white.";

export const ANCIENT_HUMAN_SCRIPT = "Tell the story through everyday choices and actions. Explain an idea through a real object, clue or situation the viewer can picture. Use a modern comparison only where it clarifies the topic. Distinguish evidence from guesses. A surviving object can show what people made or used. It cannot prove they were bored or that boredom caused art. Never claim a private motive or invent a prehistoric event.";

export const ANCIENT_HUMAN_SHOTS = "Open on the hook's visible action or object. Cut on changes in meaning. Vary the visual scale across adjacent beats: wide geography, medium action, face reaction, tight prop insert or a whiteboard diagram. Do not repeat the same camp, cave opening or full-body pose as a backdrop to unrelated actions. A prop insert fills the frame with the named object and only the hands if needed; leave the full figure and distant background out. If the narration lists objects, show those objects rather than repeating the previous action. Use an occasional sparse diagram for a useful comparison, with two or three black ink icons and a single accent on pure white; label it diagram. Use hold for most scenes, and zoom-in for selected details. Reserve cast entries for people visibly identifiable in the frame. Keep their face, hair and outfit consistent. Modern settings appear only when the narration calls for a comparison.";

export function usesRomanSetting(style, topic = "") {
  return style === "ancient-rome" || /\b(?:rome|romans?)\b/i.test(topic);
}

export const ROMAN_SETTING = "Keep this shot in the Roman setting of the story: match the stated place and era, with period-appropriate buildings, rooms, clothing and everyday objects, even in close-ups and indoors. Use civilian clothing for civilian scenes and the real location for events outside Rome.";

export const ROMAN_ART = "Hand-drawn 2D Roman history doodle on warm parchment. Characters have oversized round off-white faces, tiny black dot eyes, short ink mouths, thin black limbs and crisp dark contours. Tunic folds, sandals and period props are drawn with a few bold ink lines and solid color fills. Scenery is layered sandstone and terracotta shapes over subtle dry paper grain. Warm amber or ochre base, muted brick red and olive accents, and a parchment-colored sky in daytime outdoor scenes. Simple silhouettes with flat shadows.";

export const ROMAN_SCRIPT = "Ground the narration in specific Roman objects, routines and places. Establish the relevant era and location when known. For a daily routine, choose a role such as a shopkeeper or laborer and let that person's daily tasks carry the story. Include a daytime activity beyond bathing unless the title is about baths. Distinguish one plausible person's routine from a claim about every Roman, especially when customs differ by period or social position. Use plain descriptions of customs. Introduce unfamiliar terms through what people did with them. Avoid invented quotations, dramatized rituals and details presented as historical facts.";

export const ROMAN_SHOTS = "Choose a Roman location and a useful period object for each beat. Vary street, interior, person and prop shots according to the narration. In civilian scenes use everyday clothes and tools. Describe each returning character with a stable ID, distinctive hair, head shape and outfit colors. Keep their wardrobe and appearance in the locked cast entry. In each scene, identify them by name or role and describe pose, expression and what their hands are doing. Never improvise a new tunic color or facial feature in the scene text. Use the characterIds list for everyone visible, including in later batches. Use an empty character list for prop-only shots.";

export const STICKMAN_SCRIPT = [
  "Write like a curious, lightly funny friend explaining human history or behavior to the viewer. Use original phrasing.",
  "Open with a concrete action, object or observation that leads directly into the subject. Only use a question if the script answers it. Keep point of view and tense consistent.",
  "Let the title determine the structure. Trace events in sequence for a timeline or a daily routine, and explain cause and effect for a why question. Use documented objects, practices and locations where relevant. Never invent dates, sites or evidence.",
  "Mix punchy short sentences with medium lines. Reserve longer sentences for evidence, then land the reveal on a short line. Use occasional open loops, direct address, a light joke or a pivot when it serves the story.",
  "Close with a quick payoff and a callback to the opening. End on an observation about the people or behavior involved; a soft call to action is optional.",
  "Scale the hook and story sections to the selected duration. Output spoken narration only; no production directions or word-count footer.",
].join(" ");

export const STICKMAN_SHOTS = [
  "For each narration beat, choose one specific image that communicates its meaning. State who or what is in frame, what is visibly happening, where it happens, and the story prop that proves the point. Translate abstract thoughts into a concrete action, reaction or simple visual metaphor. Use neighboring beats to resolve fragments, without restaging their visuals.",
  "Describe the pose, hand-to-prop contact and facial expression when they matter. Give each shot one focal point and one or two setting cues. Describe props and backgrounds as outlined shapes with flat fills. Draw texture with a few short ink marks. Indicate a lamp or sunlight with solid color shapes and simple shadows.",
  "Write camera as shot size, viewpoint and focal subject placement. Vary the composition when the beat changes: a wide view to establish place, a medium shot for an action, a drawn insert for evidence or a close-up for a reaction. Frame important hands and props fully. A close-up can use a plain or simplified background, with no lens blur.",
  "Keep recurring characters' head shape, hair, outfit and colors fixed. Include only the character IDs actually visible. Name the character in the action so the renderer can match the locked design. Prop inserts and diagrams can have an empty character list. Dress people for the story's place and time.",
  "Within the shared video palette, vary the dominant flat background color and prop accent with the time, place or mood. Keep character colors fixed. Never add writing, quoted dialogue, narration, speech bubbles, signs, labels or numbers as part of the illustration. Draw blank notebook pages and blank screens where they appear.",
].join(" ");
