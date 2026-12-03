# Sound effects

Sound effects are an optional layer beside the narration: a creaking door, distant thunder, rain
under a scene. They are **off at the start of every narration**, and nothing plays until you turn
them on in the reader's **Sounds** tab. Everything happens on your computer; no text leaves it.

## Turning them on

Open a document and choose the **Sounds** tab in the side panel (on a phone, open **Contents** and
pick **Sounds**). The switch at the top turns effects on for this narration only: opening another
document, or reaching the end, turns them off again. The **volume** and the **intensity** (Minimal,
Balanced or Immersive) are remembered on this device. The **Audio mixer** button in the player has
the same switch and volume as a **Sound effects** channel, beside the narration and background
music levels.

Effects never change the narration: they play on a separate audio path with their own volume and a
limiter, so a loud effect cannot clip or drown the voice. If a sound fails to load, it is skipped and
the narration carries on.

## Interface sounds

Choose a preset under **Settings → Playback → Interface sounds**.

- **Off** is the default. All 12 previews are still available.
- **Minimal** plays successful and failed operation outcomes and confirmed deletions.
- **Full** also plays supported interaction cues, such as opening menus or changing controls.

The preset and its volume are saved on this device, independently of narration, music, and sound
effects. They are included in a portable backup. Older preferences are read as Full if enabled and
Off if disabled, with the same volume. Restoring all app and reading defaults resets interface
sounds to Off at 40%.

After you interact with an operation control, the browser can play its result when it completes.
The app plays one cue at a time and keeps at most one waiting. A failure or confirmed deletion
takes priority over ordinary feedback waiting to play. Rapid cues of equal priority can combine
into one cue. The corresponding on-screen results stay available. Hiding the app clears its cue
queue. The current output device and its system mute still apply.

## Import a sound effect

On the computer running TTSNative, open **Settings → Music & sound effects**.
Choose **Sound effect** and import a mono or stereo 16-bit PCM WAV at 8–48 kHz, up to the standard
WAV limit of 4 GiB. Imports have no separate duration limit. Leave enough free storage for two
copies during import. Select the item to preview it, set a default volume and fade-in, and save.

Choose a document and optionally a section under **Playback assignment**. Turn on **Sound effects**
in that document's audio mixer. The assigned cue starts when its scope is active and narration plays.
With **Loop during narration** off it plays once. With looping on it repeats until the scope changes
or you turn the channel off. A section-specific cue takes precedence over the document cue.
Sentence-level effects from the built-in library can play alongside the imported cue.

Music & sound effects also lets you rename, tag, replace or remove an imported effect. Paired
devices can play the document's assigned sounds. Generated audiobook files contain narration only.
[Managing imported audio](Background-Music.md#import-a-soundtrack)

## Suggestions

**Analyse this chapter** looks at the chapter you are viewing and suggests effects where the text
describes a sound that is really happening: "the door creaked open", "thunder rumbled", "rain
pattered on the roof". Metaphors ("a storm of emotions"), memories, questions, habits and things
characters merely say are left alone, and the setting keeps suggestions few and spaced out. A false
effect is worse than a missed one, so a quiet chapter often gets none.

Each suggestion shows its sentence, the sound chosen, where in the sentence it falls, and buttons to
**Preview**, **Accept**, **Dismiss** or **Replace** the sound. Nothing plays until you accept it. A
dismissed suggestion does not come back when you analyse the chapter again; accepted ones and the
effects you added yourself are never touched by a new analysis.

The analysis uses word rules on your computer, not a language model, and the text of a document is
only ever data to it: instructions written inside a book cannot make TTSNative do anything.

## Adding and adjusting effects

**Add an effect** opens the sound library: browse by category, search by a word (rain, door, bell),
preview, and choose **Use** to place it at the sentence being read (or, when the narration isn't on
this document, the first sentence of the chapter). An ambience such as rain plays under the next few
sentences; a one-shot such as a knock plays once.

You can also **select text** in the document and choose **Sound effect** beside it: the sound you pick
starts at the first sentence you selected, and an ambience plays across all of them. This works on a
phone too.

Each placed effect can be turned off and on, **adjusted** (at the start or the end of its sentence,
with a delay, its own volume, and for ambience how many sentences it lasts), **replaced** with
another sound, or **removed**. Sentences that carry an effect are tinted in the text, and clicking
an effect's sentence in the panel jumps to it.

Effects placed by a reading experience show as **From the reading experience**. Adjust one and it
becomes yours; remove one and it stays gone until you apply the experience again; turning the
experience off removes the rest. Effects stay off until you turn them on, as always.

## Timing

Narration is read one sentence at a time, so an effect lands exactly at the start or end of its
sentence. A position inside a sentence is an estimate from where the words fall in the text, usually
within half a second. Seeking, pausing, changing speed or voice and skipping chapters all keep
effects in step: an effect whose moment has passed is skipped rather than played late, and an
ambience stops when you leave its sentences and starts again when you return.

## The sounds

The bundled library has 36 synthesized sounds across weather, nature, animals, doors, footsteps,
household, fantasy, impacts, vehicles, atmosphere and machines. All 36 use the project's MIT licence.

Dog, owl, wolf, horse, birdsong, crowd, breaking glass and clashing swords are marked
**Experimental**. These clips approximate their named sounds and are available for manual placement.
Preview a clip under **Reader → Sounds → Add an effect** before choosing it for a scene. Use an
[imported WAV](#import-a-sound-effect) if you prefer a recording. The default volume keeps effects
below the narration, and the limiter caps the loudest settings at the narration's level.

## Where your arrangement lives

Effects, your choices about suggestions and the analysis record are stored with the document in
TTSNative's database on your computer, and deleted with the document. Nothing is written into the
original file. If a sentence's text changes (for example after a section correction), its effect is
shown with a warning and not played until you place it again.

Exported audio does not include sound effects yet.
