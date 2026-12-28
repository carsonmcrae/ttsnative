# Background music and the audio mixer

TTSNative can play quiet music under the narration: ambient pads, a fantasy theme, lo-fi, piano
pieces, or the sound of rain, a stream or the sea. It is off unless you turn it on, it has its own volume, and it never
changes the narration.

## The audio mixer

The **Audio mixer** button (three sliders) in the player at the bottom opens every sound level in one
place. On a phone it is next to the play controls; on a wider screen it is at the end of the position
bar.

- **Narration**: how loud the voice is, from 0 to 100 %. It starts at 100 % and is remembered on this
  device. On iPhone and iPad the narration follows the device's own volume buttons instead, and the
  mixer says so.
- **Background music**: on or off, its volume, and the track.

## Turn music on

1. Start reading a document.
2. Open the **Audio mixer**.
3. Turn on **Background music**.

The music fades in. It plays while the narration plays, fades out when you pause, and carries on from
the same place when you press play again. Moving to another sentence or section, changing the voice,
the speed or the pace, and a sleep timer don't interrupt it.

**From 2.9.0, the player remembers the switch on this device.** Music starts off. Turn it on
once to hear it when you play another chapter or document in the Library. Pausing or finishing
a chapter stops the music. Reopening the app stays quiet until you play. Turn the switch off to
keep it off. In 2.8.0 and earlier, turn music on again for each new narration.

The setting belongs to the app or browser profile at this address. A different browser or paired
phone has its own switch. Clearing site data resets it, and a browser that blocks storage may
forget it when you close the page. A backup can carry the track and level without turning music
on. Music can fill gaps between sentences, but your Bluetooth speaker still controls when it sleeps.

## Choose a track

Select **Browse** in the audio mixer to open the library:

- **Search music** finds tracks by name, creator, or category. Open **Filters & sort** to narrow by
  category or sort by title or duration.
- **Preview** (the play button beside a track) lets you hear a track for up to 20 seconds. If music is
  playing, the preview replaces it for a moment; the narration keeps going. Closing the library stops
  the preview. Previewing never turns music on.
- **Select a track** to use it. If music is playing, it crossfades to the new track.

## Import a soundtrack

On the computer running TTSNative, open **Settings → Music & sound effects**.
Choose **Background music** and select **Import WAV file**. Use mono or stereo 16-bit PCM WAV,
8–48 kHz, up to the standard WAV limit of 4 GiB. Imports have no separate duration limit.
Leave enough free storage for two copies during import. The selected file stays where it is.
TTSNative stores a local copy of the PCM audio and drops embedded file metadata.

1. Select the item under **Managed audio**. Preview it, give it a descriptive name, add comma-separated tags,
   and choose its default volume, fade-in and loop. Select **Save audio settings**.
2. Under **Playback assignment**, choose a document and select **Entire document** or a section.
   Select **Assign here**. A section assignment takes precedence while that section is playing.
3. Open the document, start narration and turn on **Background music** in the mixer. The mixer shows the
   assigned track. Its volume slider scales the track's default volume. Pausing narration also pauses the track.

The global search on this computer finds imported items by name and tags. **Replace audio file** keeps
the item's settings and assignments. **Remove imported item** removes its assignments and the managed
copy when no other item uses it. If the managed copy goes missing, select the item and replace its file.
Both portable backup options include imported audio. Paired devices can play audio assigned to a document.
Use the host computer to manage the library. Audiobook exports contain narration only.

Open **Settings → Storage → Imported music and sound effects** to review recent imports and
replacements or remove managed copies.

## Two optional offline tracks

The [optional music ZIP](https://github.com/carsonmcrae/ttsnative/raw/refs/heads/main/docs/media/optional-music.zip)
contains Joth’s soft piano loop **JRPG Piano** (25 seconds) and Kilua Boy’s ambient **Sunset Walk**
(77 seconds). Download the 3.64 MiB ZIP once and extract it. On the host computer, open
**Settings → Music & sound effects**, select **Background music** and use
**Import WAV file** for each track. Follow the assignment steps above to play either one offline.

Both creators released these recordings under CC0. The included credits list the original sources,
recording and WAV checksums, and loop edits. The two WAVs use 4.65 MiB of managed storage.

## Volume

The music's volume goes from 0 to 100 %. It starts at 10 %, which keeps the music well below the
voice. It is separate from the narration: the music slider never changes how loud the narration is,
and the narration slider never changes the music. Both are saved on this device; another computer or
phone keeps its own.

## The library

Seventeen tracks, about 66 minutes in all, chosen to sit quietly under a voice: no singing, no sudden
loud parts. They run from about a minute and a half to eight minutes, and each one loops smoothly,
so it can play for as long as you listen. However long a track is, playing it takes the same small
amount of memory: TTSNative plays it in pieces of about 20 seconds, blended into each other.

| Category  | Tracks                                                                                                                                                                                                |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ambient   | Contemplation · Calm Ambient 1 (Synthwave 4k)                                                                                                                                                         |
| Fantasy   | Rising Moon · Lament for a Warrior's Soul                                                                                                                                                             |
| Cinematic | Waiting II                                                                                                                                                                                            |
| Lo-fi     | Washed Up · Currents We Used to Know                                                                                                                                                                  |
| Focus     | Gymnopédie No. 1 (Satie) · Calm Piano 1 (Vaporware) · Nocturne in B-flat minor, Op. 9 No. 1 (Chopin) · Moonlight Sonata, first movement (Beethoven) · Pathétique Sonata, Adagio cantabile (Beethoven) |
| Nature    | Soft rain on a tile roof · Brook, stream · Gentle ocean waves · Rain in the forest · Small stream                                                                                                     |

Every track was placed in the public domain by the people who made it (or, for the classical pieces,
both the music and the recording are in the public domain), so it is free to share and use.
**Credits and licences** in the library lists each creator, where the track came from and how it
was edited.

## Privacy

The music ships with TTSNative and plays from your own computer. Nothing is downloaded or sent anywhere,
and it works without an internet connection.

## Exported audio

Exports contain the narration only. Music isn't added to exported files.

## If something goes wrong

- **"Couldn't play …"** means a track couldn't load. Narration carries on. If the selected
  track failed, music switches off. Pick a different track if needed, then turn music back on.
- **"The browser blocked music"** means the player needs another tap. Pause and press **Play**
  or try the preview again. The player keeps your switch setting.
- **"Background music isn't available in this browser."**: the browser can't play music this way.
  Narration still works. Use a current version of Chrome, Edge, Firefox or Safari.
- **The music is too loud or too quiet**: adjust the music's volume in the audio mixer, not the
  narration's.
