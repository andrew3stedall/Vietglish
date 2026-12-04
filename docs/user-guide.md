# User guide

How to use Vietglish in a real conversation. Everything here applies to every language (Vietnamese, Hindi, Thai, Mauritian Creole, Filipino, Mandarin); only the language changes.

**Mauritian Creole** works less well than the others. ElevenLabs can't hear or speak it, so the app treats it as French: what they say is heard as French and then turned into English, and your replies are written in Creole but your voice reads them with a French accent. Teach the app your voice early (hold the button a few times), because in hands-free it can't tell Creole from English by the letters.

**Filipino** is written in the same letters as English, and Filipinos switch into English mid-sentence (Taglish), so the same goes for hands-free: teach the app your voice early, or a mostly-English sentence of theirs may land on your side.

**Mandarin** is written in Chinese characters, so hands-free can tell it from English by the text. Its speech has no spaces, so a long stretch may stay in one bubble until they pause. Speech recognition has not been tried with real speakers yet.

## Acts and scenes

- An **act** is someone or somewhere you talk to, in one language: "Lan's family" in Vietnamese, "Dadi ji's house" in Hindi. It holds the **Who am I talking to?** note and **Only … + English**, and you can have several in the same language. The first screen asks you to create one.
- A **scene** is one conversation in an act. Tap **New scene** on the first screen (it uses the act chip you've picked, or asks which act). Every line is saved as it's translated, with the time it was said, so you can leave and reopen a scene later and carry on: Claude picks up from its last lines.
- The first screen (**Scenes**) lists every scene, newest first, grouped by date; tap an act chip to see only that act. Each scene's ••• menu has **Rename**, **Move to another act…** (same language only), **Archive** and **Delete…**. A new scene is called after its first line. Once it has 6 lines across at least 2 speeches, or when you leave it, it names itself after what it's about ("Renting a motorbike"), unless you've renamed it; a scene of only greetings keeps its first line. Rename it any time; your name is never replaced.
- **Export:** **Export as text** in a scene's ••• menu (or **Export** in its settings) downloads it as a Markdown file: every line with who said it, the time (in your phone's time zone), the English and the other language. It opens in any text editor or notes app.
- **Search (🔍 on the Scenes screen):** finds a line in any scene, archived ones included, in English or the other language. Accents and capitals don't matter ("com" finds "cơm"), a word can be just its start, and every word you type must be in the same line. Tap a match to open the scene at that line.
- **Archived:** scenes with no new lines for 30 days move to **Archived scenes** at the bottom of the list, and you can archive a scene or a whole act by hand. Nothing is deleted automatically, and adding a line to an archived scene brings it back.

## A scene

```
┌──────────────────────────────────────────────┐
│ ‹  Dinner at Cô Lan's ✎                 [⚙] │  ← back, rename, scene settings
│    🍜 Lan's family · Vietnamese ⇄ English    │  ← its act
├──────────────────────────────────────────────┤
│ ┌ (Cô Lan ✎) ───────────────┐                │  ← tap the name to edit
│ │ Have you eaten yet?       │  ← English     │
│ │ Con ăn cơm chưa?          │  ← their words │
│ └───────────────────────────┘                │
│          ┌ You ──────────── (🔊 Play again) ┐│
│          │ Dạ con ăn rồi, cảm ơn cô.        ││
│          │ Yes I have, thank you.           ││
│          └──────────────────────────────────┘│
│ ┌ Someone ─── ● Listening… ┐                 │  ← live, while they talk
│ │ Vậy thì …                │                 │
│ └──────────────────────────┘                 │
├──────────────────────────────────────────────┤
│ (● Listening · both of you)   Hands-free [●] │  ← status
│ ( ⏸ )  (  🎤 Talk in English · Tap or hold ) │  ← pause, talk button
└──────────────────────────────────────────────┘
```

### Controls

| Control | What it does |
| --- | --- |
| **Start translating** | The big button when the app is idle. Turns the microphone on. Until then nothing is recorded or sent anywhere. |
| **Talk button** | Once started, the big button. **Hold** it, speak English and let go to translate and speak, or **tap** it, speak, and tap again. Pressing it also cuts off any voice that is still playing. While your voice is playing it becomes **Stop playback**. |
| **Pause (⏸)** | Turns the microphone off again and stops any voice that is playing. Translations still in progress finish on screen but aren't spoken. |
| **Hands-free** | Next to the status. When on, nobody has to press anything: the app works out who said each sentence. See [Hands-free](#2-hands-free). Remembered for every scene. |
| **Back (‹)** | To the list of scenes. Everything said so far is already saved. |
| **Scene title (✎)** | Rename the scene. Clear the name to go back to calling it after its first line. |
| <kbd>Space</kbd> | Hold to talk from the keyboard, unless a field, switch or menu has focus. With the talk button focused, <kbd>Enter</kbd> works like a tap. |
| **Play again / Stop** | On each of your lines: hear it again, or stop it while it plays. |
| **Try again** | On a line that couldn't be translated: translate it again. |
| **Tap a line** | Once a line is finished (not while it's still being said or translated): **Edit line** opens. Fix what the app heard and **Save** to translate it again (it isn't read aloud), or **Delete line** to take out noise or chatter that isn't part of the scene. **Undo** in the message that follows puts it back. The ✎ beside each finished line does the same (on a computer it shows when you point at the line). |
| **Speaker tag** | On their lines: name that person, or correct a voice match. See [Several people talking](#several-people-talking). |

**Scene settings (⚙)** shows the scene's act with **Edit act**, plus **Rename**, **Move…**, **Archive** and **Delete scene…**, and a link to **App settings**.

**Act settings** (Edit act, here or on the act's card in the list) apply to every scene in the act, and changes are used from the next translation on:

| Setting | What it does |
| --- | --- |
| **Language** | The act's other language. Fixed once the act has a scene; make another act for another language. |
| **Who am I talking to?** | A short note sent with every translation so Claude picks the right pronouns, politeness and tone (Vietnamese anh/chị/cô…, Hindi आप/तुम and -जी, Filipino po and Tita/Kuya, Mandarin 你 and 奶奶/叔叔 in casual speech). In Hindi and Thai, saying whether you're a man or a woman helps too: Hindi verbs change with gender, and Thai uses ผม/ครับ for a man and ฉัน/ค่ะ for a woman. Without it, the app assumes you're a man. |
| **Only Vietnamese + English** | On by default. Speech-to-text only considers the act's language and English, so it stops guessing other languages. Turn it off if someone switches to a third language. See [Only two languages](#only-two-languages). |

**App settings** (⚙ on the list, or from scene settings) apply to every act:

| Setting | What it does |
| --- | --- |
| **Voice for your replies** | Which of your ElevenLabs voices speaks your lines in the act's language. Your own (cloned, professional and designed) voices are listed first. |
| **Read English to me** | Reads their translated lines aloud with your browser's built-in English voice, for when you can't look at the screen. The word being read is lit up (if your browser's voice reports word positions; most built-in voices do). The mic pauses while it reads. |
| **Recognising you in hands-free** | Whether the app knows your voice yet. It learns from everything you say with the talk button, and hands-free then tells you from them by voice. **Forget** deletes it. See [Recognising your own voice](#recognising-your-own-voice). |
| **Saved voices** | Everyone whose voice you saved, with **Forget** for each. |
| **Install app** | Adds Vietglish to your home screen so it opens full screen like an app. Opening the app in a browser also asks you to install it, each time, until you install it or tap **Not now** (then it stays here). On iPhone it explains Share → Add to Home Screen in Safari instead. Hidden once installed. |
| **Download backup** | Saves a copy of every act and scene to your device. Saved voices aren't included. |

### Status

| Status | Meaning |
| --- | --- |
| Ready | Not started yet. The mic is off. |
| Paused | You paused. The mic is off. |
| Connecting… | Opening a speech-to-text connection. Audio captured during this moment is kept and sent once connected, so you can start talking straight away. |
| Reconnecting… | The connection dropped; the app reconnects by itself. |
| Listening for Vietnamese | Normal mode. Anything said is treated as them speaking Vietnamese. |
| Listening · both of you | Hands-free mode. |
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

The talk button still works: use it if the app keeps mistaking one of your sentences for Vietnamese. While someone is talking, their bubble says **Someone** until the sentence ends and the app has decided who it was.

#### Recognising your own voice

Once the app knows your voice, hands-free decides who is talking **by voice instead of by language**. A sentence in your voice is always yours, even if it was detected as Vietnamese or Hindi, and their English (common in Hinglish) stays on their side.

- **It learns by itself.** Everything you say while holding the talk button is certainly you, so each of those sentences adds to your voiceprint. After about 6 seconds of speech, **Recognising you in hands-free** in the settings says it knows your voice. Before that, it shows how much it has heard.
- **It keeps learning** every time you hold the button, so it gets more reliable and keeps up with different rooms and mics.
- It is shared by every act and kept after reloads, in `data/voiceprints.json`, like saved people.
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

In the same dialog, turn on **Remember their voice** and press **Save**. The app needs about 2 seconds of that person's speech first; until then the switch is off and the button says **Save name**, which names them for this conversation only. Next time they talk, even on another day, their tag shows their name with a sound-wave icon to say it was recognised by voice. Their "how to address them" note goes to the translator too.

- **If it guesses wrong**, tap the tag and choose **Not *name***. It won't suggest that person for that voice again in this session.
- **Saving again** after more conversation adds to their voiceprint, which makes recognition more reliable.
- **Saved voices** in the settings lists everyone saved, with **Forget** to delete them.
- **Ask people before saving their voice.** Only a voiceprint is stored, not a recording, in `data/voiceprints.json` on the computer running the app. Nothing about it is sent to ElevenLabs or Anthropic.
- Short replies like "dạ" carry too little voice to recognise. Their tag picks up the name once the person has said a little more.

The tags only last while the connection stays up. Speaker numbers carry on across your replies, but pausing and starting again, or switching Hands-free, starts the numbering for new people again. Names you type without **Remember their voice** are forgotten on reload.

### 3. Replaying a line

Tap **Play again** on any of your Vietnamese lines to hear it again, for example if they didn't catch it. Replaying stops anything else that is playing; **Stop** (on the line, or the big button) cuts it short.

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

**Earlier lines help.** Claude sees the last 8 translated lines, so it can resolve "it", "there" or a mis-heard word from context. Start a **New scene** when you change topic or person, so the old lines don't confuse it.

## What is and isn't kept

- Every scene is saved on the computer running the app, line by line, as soon as each line is translated: what was heard, its translation, the time and who said it. Acts and app settings are saved there too. Nothing is deleted unless you delete it: a whole scene, or [a single line](#controls). A line you edit is saved again with its new words and translation. See [Privacy](../README.md#privacy-in-one-paragraph).
- Lines still being translated, and the live text while someone is talking, aren't saved.
- Voices you chose to remember, and your own voice, are kept as voiceprints in `data/voiceprints.json` on the computer running the app, until you **Forget** them or delete the file.
- See [Configuration → Where settings live](configuration.md#where-settings-live).
