# User guide

How to use Vietglish in a real conversation. Everything here applies to every language screen (Vietglish for Vietnamese, Hinglish for Hindi); only the language changes.

## The screen

```
┌───────────────────────────────────────────────────────────┐
│ Vietglish ▾                            Translate mode [●] │  ← language menu, master on/off
├───────────────────────────────────────────────────────────┤
│ My voice [My clone ▾]        Hands-free [ ]               │
│ Read English to me [ ]  Who am I talking to? [_________]  │  ← settings
├───────────────────────────────────────────────────────────┤
│ ┌ THEM ─────────────────────┐                             │
│ │ Have you eaten yet?       │  ← English translation      │
│ │ Con ăn cơm chưa?          │  ← what they said           │
│ └───────────────────────────┘                             │
│                    ┌ YOU ─────────────────────────────┐   │
│                    │ Dạ con ăn rồi, cảm ơn cô.        │   │ ← tap to replay
│                    │ Yes I have, thank you.           │   │
│                    └──────────────────────────────────┘   │
│ ┌ THEM · HEARING ┐                                        │
│ │ Vậy thì …      │  ← live text while someone is talking  │
│ └────────────────┘                                        │
├───────────────────────────────────────────────────────────┤
│              ● Listening for Vietnamese…                  │  ← status line
│            (       Hold to talk        )                  │  ← talk button
│                  Clear conversation                       │
└───────────────────────────────────────────────────────────┘
```

### Controls

| Control | What it does |
| --- | --- |
| **Screen name (Vietglish ▾)** | Opens the language menu. Pick another language to switch to its screen (e.g. Hinglish for Hindi, at `/hinglish`). Switching stops the mic and starts an empty conversation. Bookmark a screen's address to open it directly. |
| **Translate mode** | Turns the microphone on and off. When off, nothing is recorded or sent anywhere. Turning it off also stops any voice that is playing. |
| **My voice** | Which of your ElevenLabs voices speaks your Vietnamese lines. Your own (cloned, professional and designed) voices are listed first. The choice is remembered in this browser. |
| **Hands-free** | When on, you don't hold the button. Each sentence's language decides who said it. See [Hands-free](#2-hands-free). Remembered in this browser. |
| **Read English to me** | Reads their translated lines aloud with your browser's built-in English voice, for when you can't look at the screen. The mic pauses while it reads. Remembered in this browser. |
| **Recognise me** | Whether the app knows your voice yet. It learns from everything you say while holding the talk button, and hands-free then tells you from them by voice. **Forget** deletes it. See [Recognising your own voice](#recognising-your-own-voice). |
| **Who am I talking to?** | A short note sent with every translation so Claude picks the right pronouns, politeness and tone (Vietnamese anh/chị/cô…, Hindi आप/तुम and -जी). On Hinglish, saying whether you're a man or a woman helps too, since Hindi verbs change with gender. Remembered in this browser, separately for each language. |
| **Talk button** | Hold to speak English. Release to translate and speak. Pressing it also cuts off any voice that is still playing. |
| <kbd>Space</kbd> | Same as holding the talk button, as long as you're not typing in the note box. |
| **Your Vietnamese line** | Tap or click it to hear it again. |
| **Clear conversation** | Empties the screen. The last few lines are also what Claude uses as context, so clearing starts its memory fresh too. |

### Status line

| Status | Meaning |
| --- | --- |
| Translate mode is off | The mic is off. |
| Connecting… | Opening a speech-to-text connection. Audio captured during this moment is kept and sent once connected, so you can start talking straight away. |
| Listening for Vietnamese… | Normal mode. Anything said is treated as them speaking Vietnamese. |
| Listening hands-free (Vietnamese or English)… | Hands-free mode. |
| Listening to you (English)… | You're holding the button. |
| Speaking… | Your voice (or the English read-out) is playing. The mic is paused so it doesn't transcribe the app itself. |

## Three ways to talk

### 1. Hold to talk (default)

Best for reliability, especially with short replies.

1. Turn on **Translate mode**. The app listens for Vietnamese.
2. They talk. Each sentence appears as a **Them** bubble: the English translation in large text with their original Vietnamese underneath. Translations stream in word by word.
3. To reply, hold the button (or <kbd>Space</kbd>) and speak English.
4. Let go. Your sentence appears as a **You** bubble, the Vietnamese translation streams in, and then it is spoken in your voice.
5. While your voice plays, the mic pauses. When it finishes, the app goes back to listening for Vietnamese.

You can say several sentences in one hold. Each sentence becomes its own bubble and they're spoken in order.

### 2. Hands-free

Turn on **Hands-free** and nobody presses anything. The speech-to-text service detects the language of each sentence:

- Vietnamese → a **Them** bubble, translated into English.
- English → a **You** bubble, translated into Vietnamese and spoken in your voice.

The talk button changes to **Hold to force English**. Use it if the app keeps mistaking one of your sentences for Vietnamese.

#### Recognising your own voice

Once the app knows your voice, hands-free decides who is talking **by voice instead of by language**. A sentence in your voice is always yours, even if it was detected as Vietnamese or Hindi, and their English (common in Hinglish) stays on their side.

- **It learns by itself.** Everything you say while holding the talk button is certainly you, so each of those sentences adds to your voiceprint. After about 6 seconds of speech, **Recognise me** in the settings shows **✓ Knows your voice**, and the status line says "knows your voice". Before that, it shows how much it has heard.
- **It keeps learning** every time you hold the button, so it gets more reliable and keeps up with different rooms and mics.
- It is shared by every language screen and kept after reloads, in `data/voiceprints.json`, like saved people.
- **Forget** next to it deletes your voiceprint. Do that if someone else spoke while you held the button and it starts getting confused.
- Very short sentences carry too little voice to judge on their own. Once you've said a few sentences in a session, your short replies follow the rest of your voice. If the voice check can't decide, or takes longer than 2 seconds, the sentence goes by its language as before.

Hands-free works best with full sentences. Very short replies like "dạ", "ừ" or "ok" can be put on the wrong side. If that happens a lot, switch back to hold-to-talk.

### Several people talking

When more than one person is speaking Vietnamese, each of their bubbles gets a coloured tag (**Speaker 1**, **Speaker 2**…). If two people speak back to back without a pause, the app splits what was heard into one bubble per person. Tap a tag to give that person a name, such as "Cô Lan". Names and speaker numbers are passed to the translator, which helps it pick the right Vietnamese pronouns for whoever spoke to you last.

#### Remembering people

In the same dialog, turn on **Remember their voice** and press **Save**. The app needs about 2 seconds of that person's speech first; the dialog says how much it has heard. Next time they talk, even on another day, their tag shows their name with a ◉ to say it was recognised by voice. Their "how to address them" note goes to the translator too.

- **If it guesses wrong**, tap the tag and choose **Not *name***. It won't suggest that person for that voice again in this session.
- **Saving again** after more conversation adds to their voiceprint, which makes recognition more reliable.
- **Saved voices** in the settings lists everyone saved, with **Forget** to delete them.
- **Ask people before saving their voice.** Only a voiceprint is stored, not a recording, in `data/voiceprints.json` on the computer running the app. Nothing about it is sent to ElevenLabs or Anthropic.
- Short replies like "dạ" carry too little voice to recognise. Their tag picks up the name once the person has said a little more.

The tags only last while the connection stays up. Speaker numbers carry on across your replies, but turning Translate mode off and on, or switching Hands-free, starts the numbering for new people again. Names you type without **Remember their voice** are forgotten on reload.

### 3. Replaying a line

Tap any of your Vietnamese lines to play it again, for example if they didn't catch it. Replaying stops anything else that is playing.

## Speakers vs earbuds

Everything the app plays, both your Vietnamese voice and the optional English read-out, goes to your device's current audio output. The app can't send one to a speaker and the other to earbuds.

- **Use the speaker (recommended).** The other person needs to hear your Vietnamese voice, so play it out loud from the laptop, phone or a Bluetooth speaker.
- **Earbuds** only make sense if you're showing them the screen or don't need them to hear your voice, because your Vietnamese lines will play in your ears.

The mic pauses whenever the app is speaking so it never hears and re-translates its own voice. While a line is playing, anything they say is not captured, so let it finish before they reply. Pressing the talk button cuts the playback short.

**Read English to me** also pauses the mic while it reads. Leave it off unless you can't look at the screen. It makes each of their sentences take longer.

The mic uses the browser's echo cancellation and noise suppression.

## Tips for good translations

**Fill in "Who am I talking to?"** Vietnamese pronouns depend on age and relationship, and getting them wrong sounds odd or rude. A short note fixes it, for example:

- `my girlfriend's mum, call her cô, I'm cháu`
- `a shop owner about my age, use anh/em, I'm em`
- `my partner's grandfather, very formal, call him ông, I'm cháu`

Without a note, Claude uses the earlier conversation as a guide and otherwise chooses warm, polite forms.

**Speak in whole sentences.** Each sentence is transcribed and translated as it is finished, so complete thoughts translate better than fragments.

**Pause briefly between sentences.** The speech-to-text service uses a short silence to decide a sentence has ended.

**Names and places.** If a name keeps coming out wrong, mention it in the note box, for example `her name is Thảo`.

**Earlier lines help.** Claude sees the last 8 translated lines, so it can resolve "it", "there" or a mis-heard word from context. Use **Clear conversation** when you change topic or person.

## What is and isn't kept

- The conversation is only in the open page. Reloading or closing the tab erases it.
- Voices you chose to remember, and your own voice, are kept as voiceprints in `data/voiceprints.json` on the computer running the app, until you **Forget** them or delete the file.
- Your voice choice, the note, and the two switches are saved in this browser (`localStorage`) so they're there next time.
- See [Configuration → What the browser remembers](configuration.md#what-the-browser-remembers) for the exact keys.
