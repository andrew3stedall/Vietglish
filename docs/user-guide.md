# User guide

How to use Vietglish in a real conversation. Everything here applies to every language screen (Vietglish for Vietnamese, Hinglish for Hindi); only the language changes.

## The screen

```
┌──────────────────────────────────────────────┐
│ Vietglish                               [⚙] │  ← settings
│ (Vietnamese + English ▾)                     │  ← language menu
├──────────────────────────────────────────────┤
│ ┌ (Cô Lan ✎) ───────────────┐                │  ← tap the name to edit
│ │ Have you eaten yet?       │  ← English     │
│ │ Con ăn cơm chưa?          │  ← their words │
│ └───────────────────────────┘                │
│          ┌ You ────────────────── (🔊 Play) ┐│
│          │ Dạ con ăn rồi, cảm ơn cô.        ││
│          │ Yes I have, thank you.           ││
│          └──────────────────────────────────┘│
│ ┌ Someone ─── ● Live draft ┐                 │  ← live, while they talk
│ │ Vậy thì …                │                 │
│ └──────────────────────────┘                 │
├──────────────────────────────────────────────┤
│ (● Listening to both of you)  Hands-free [●] │  ← status
│ ( ⏸ )  (  🎤 Reply in English · Tap or hold )│  ← pause, talk button
└──────────────────────────────────────────────┘
```

### Controls

| Control | What it does |
| --- | --- |
| **Start translating** | The big button when the app is idle (**Resume translating** after a pause). Turns the microphone on. Until then nothing is recorded or sent anywhere. |
| **Talk button** | Once started, the big button. **Hold** it, speak English and let go to translate and speak, or **tap** it, speak, and tap again. Pressing it also cuts off any voice that is still playing. While your voice is playing it becomes **Stop playback**, and if the microphone was blocked it becomes **Try microphone again**. |
| **Pause (⏸)** | Turns the microphone off again and stops any voice that is playing. Translations still in progress finish on screen but aren't spoken. |
| **Hands-free** | Next to the status. When on, nobody has to press anything: the app works out who said each sentence. See [Hands-free](#2-hands-free). Remembered in this browser. |
| **Language (Vietnamese + English ▾)** | Opens the language menu. Pick another language to switch to its screen (e.g. Hinglish for Hindi, at `/hinglish`). If there's a conversation on screen, the app asks first, because switching starts an empty one. Bookmark a screen's address to open it directly. |
| <kbd>Space</kbd> | Hold to talk from the keyboard, unless a field, switch or menu has focus. With the talk button focused, <kbd>Enter</kbd> works like a tap. |
| **Play** | On each of your lines: hear it again. While a line plays it says **Playing**, and the big **Stop playback** button stops it. |
| **Retry translation** | On a line that couldn't be translated (your words stay on it, with the reason underneath): translate it again. |
| **Speaker tag** | On their lines: name that person, or correct a voice match. See [Several people talking](#several-people-talking). |

**Settings (⚙)** holds what you set once:

| Setting | What it does |
| --- | --- |
| **Voice for spoken replies** | Which of your ElevenLabs voices speaks your Vietnamese lines. Your own (cloned, professional and designed) voices are listed first. Remembered in this browser. |
| **Only Vietnamese + English** | On by default. Speech-to-text only considers the screen's language and English, so it stops guessing other languages. Turn it off if someone switches to a third language. The label follows the screen (**Only Hindi + English** on Hinglish). See [Only two languages](#only-two-languages). Remembered in this browser. |
| **Read English aloud** | Reads their translated lines aloud with your browser's built-in English voice, for when you can't look at the screen. The word being read is lit up (if your browser's voice reports word positions; most built-in voices do). The mic pauses while it reads. Remembered in this browser. |
| **Conversation context** | A short note sent with every translation so Claude picks the right pronouns, politeness and tone (Vietnamese anh/chị/cô…, Hindi आप/तुम and -जी). On Hinglish, saying whether you're a man or a woman helps too, since Hindi verbs change with gender. Remembered in this browser, separately for each language. |
| **Your voice in hands-free** | Whether the app knows your voice yet. It learns from everything you say with the talk button, and hands-free then tells you from them by voice. **Forget** deletes it. See [Recognising your own voice](#recognising-your-own-voice). |
| **Saved voices** | Everyone whose voice you saved, with **Forget** for each. |
| **Clear conversation** | Empties the screen, after asking. The last few lines are also what Claude uses as context, so clearing starts its memory fresh too. |

### Text size

Text is sized like the rest of your phone and follows its text-size setting: Android's font size (Chrome uses it unless you changed Chrome's own text scaling) and, on iPhone, **Settings → Display & Brightness → Text Size**. Make it bigger or smaller there.

### Status

| Status | Meaning |
| --- | --- |
| Ready | Not started yet. The mic is off. |
| Paused | You paused. The mic is off. |
| Connecting… | Opening a speech-to-text connection. Audio captured during this moment is kept and sent once connected, so you can start talking straight away. |
| Reconnecting… | The connection dropped; the app reconnects by itself. The talk button is greyed out (**When reconnected**) until speech is getting through again. |
| Microphone off | The browser refused the microphone. Allow it in the site settings, then press **Try microphone again**. |
| Listening for Vietnamese | Normal mode. Anything said is treated as them speaking Vietnamese. |
| Listening to both of you | Hands-free mode. Shortened to Listening when the row is too narrow, for example with large text. |
| Listening to you | You're using the talk button. |
| Speaking Vietnamese / Reading English aloud | Your voice (or the English read-out) is playing. The mic is paused so it doesn't transcribe the app itself. |

## Three ways to talk

### 1. Hold to talk (default)

Best for reliability, especially with short replies.

1. Tap **Start translating**. The app listens for Vietnamese.
2. They talk. The sentence they're saying right now shows in a dashed bubble, translated as they go. As soon as they move on to the next sentence, the finished one becomes its own **Them** bubble and stays put: the English translation in large text with their original Vietnamese underneath. So you can follow one sentence at a time even if they talk for a long while without pausing. Once in a while a finished bubble is corrected: a word fixed when speech-to-text hears it better, or the bubble folded back into the dashed one if the sentence turned out to carry on.
3. To reply, hold the talk button (or <kbd>Space</kbd>) and speak English. Or tap it, speak, and tap again.
4. While you talk, your words appear in a dashed **You** bubble with the Vietnamese translation building up above them. It is re-translated as speech-to-text corrects itself, so it may change a little as you go.
5. Let go (or tap again). The bubble becomes a finished **You** bubble and is spoken in your voice. If the live translation had already caught up with your last words, it is used as is and the voice starts straight away; otherwise the rest streams in first.
6. While your voice plays, the word being spoken is lit up so you (and they) can read along, and the mic pauses. When it finishes, the app goes back to listening for Vietnamese.

Anything you finish saying while still holding waits until you let go before it's spoken. You can say several sentences in one go. Each sentence becomes its own bubble and they're spoken in order.

### 2. Hands-free

Turn on **Hands-free** and nobody presses anything. The speech-to-text service detects the language of each sentence:

- Vietnamese → a **Them** bubble, translated into English.
- English → a **You** bubble, translated into Vietnamese and spoken in your voice.

The talk button still works: use it if the app keeps mistaking one of your sentences for Vietnamese. While someone is talking, their bubble says **Someone** (with **Live draft** once a draft translation shows) until the sentence ends and the app has decided who it was.

#### Recognising your own voice

Once the app knows your voice, hands-free decides who is talking **by voice instead of by language**. A sentence in your voice is always yours, even if it was detected as Vietnamese or Hindi, and their English (common in Hinglish) stays on their side.

- **It learns by itself.** Everything you say while holding the talk button is certainly you, so each of those sentences adds to your voiceprint. After about 6 seconds of speech, **Your voice in hands-free** in the settings says it knows your voice. Before that, it shows how much it has heard.
- **It keeps learning** every time you hold the button, so it gets more reliable and keeps up with different rooms and mics.
- It is shared by every language screen and kept after reloads, in `data/voiceprints.json`, like saved people.
- **Forget** next to it deletes your voiceprint. Do that if someone else spoke while you held the button and it starts getting confused.
- Very short sentences carry too little voice to judge on their own. Once you've said a few sentences in a session, your short replies follow the rest of your voice. If the voice check can't decide, or takes longer than 2 seconds, the sentence goes by its language as before.

Hands-free works best with full sentences. Very short replies like "dạ", "ừ" or "ok" can be put on the wrong side. If that happens a lot, switch back to hold-to-talk.

#### Only two languages

Left to itself, the speech-to-text service guesses from dozens of languages, and an unclear Vietnamese sentence can come out as some other language. With **Only Vietnamese + English** on (the default), it only chooses between the two:

- **Hands-free:** each sentence is heard as Vietnamese or English. Which side it goes on is decided from the text: Vietnamese tone marks mean them, plain English means you (or by voice, once the app knows yours).
- **Hold-to-talk:** their side already expects Vietnamese; English is now the only other language it will consider, which helps with English words dropped into Vietnamese.

It narrows the guess, not what can be written: if someone really does speak a third language, the service may still write it out. Turn the switch off when a conversation needs more than two languages.

### Several people talking

When more than one person is speaking Vietnamese, each of their bubbles gets a coloured tag (**Speaker 1 ✎**, **Speaker 2 ✎**…). If two people speak back to back without a pause, the app splits what was heard into one bubble per person. Tap a tag to give that person a name, such as "Cô Lan". Names and speaker numbers are passed to the translator, which helps it pick the right Vietnamese pronouns for whoever spoke to you last.

#### Remembering people

In the same dialog, leave **Recognise them next time** on and press **Save name and voice**. The app needs about 2 seconds of that person's speech first; until then the switch isn't shown, the Name field says so, and **Save for this chat** names them for this conversation only. Next time they talk, even on another day, their tag shows their name with a sound-wave icon to say it was recognised by voice. Their "how to address them" note goes to the translator too.

- **If it guesses wrong**, tap the tag, choose **Wrong person?**, type who it really is and save. It won't suggest that person for that voice again in this session. **Cancel** leaves the match as it was.
- **Saving again** after more conversation adds to their voiceprint, which makes recognition more reliable.
- **Saved voices** in the settings lists everyone saved, with **Forget** to delete them.
- **Ask people before saving their voice.** Only a voiceprint is stored, not a recording, in `data/voiceprints.json` on the computer running the app. Nothing about it is sent to ElevenLabs or Anthropic.
- Short replies like "dạ" carry too little voice to recognise. Their tag picks up the name once the person has said a little more.

The tags only last while the connection stays up. Speaker numbers carry on across your replies, but pausing and starting again, or switching Hands-free, starts the numbering for new people again. Names you save without **Recognise them next time** are forgotten on reload.

### 3. Replaying a line

Tap **Play** on any of your Vietnamese lines to hear it again, for example if they didn't catch it. Replaying stops anything else that is playing; the big **Stop playback** button cuts it short.

## Speakers vs earbuds

Everything the app plays, both your Vietnamese voice and the optional English read-out, goes to your device's current audio output. The app can't send one to a speaker and the other to earbuds.

- **Use the speaker (recommended).** The other person needs to hear your Vietnamese voice, so play it out loud from the laptop, phone or a Bluetooth speaker.
- **Earbuds** only make sense if you're showing them the screen or don't need them to hear your voice, because your Vietnamese lines will play in your ears.

The mic pauses whenever the app is speaking so it never hears and re-translates its own voice. While a line is playing, anything they say is not captured, so let it finish before they reply. Pressing the talk button cuts the playback short.

**Read English aloud** also pauses the mic while it reads. Leave it off unless you can't look at the screen. It makes each of their sentences take longer.

The mic uses the browser's echo cancellation and noise suppression.

## Tips for good translations

**Fill in "Conversation context"** Vietnamese pronouns depend on age and relationship, and getting them wrong sounds odd or rude. A short note fixes it, for example:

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
- Your voice choice, the note, and the switches are saved in this browser (`localStorage`) so they're there next time.
- See [Configuration → What the browser remembers](configuration.md#what-the-browser-remembers) for the exact keys.
