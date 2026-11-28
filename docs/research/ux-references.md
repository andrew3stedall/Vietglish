# UX reference apps for Vietglish

Research for the UX review of Vietglish. Vietglish is a phone-first, two-person live translator with a hold-to-talk button, a hands-free mode, saved voices that identify who is speaking, and spoken replies in the user's own voice. Below are the closest well-designed apps to measure it against. Every claim cites the vendor's own page. Fetched 2026-11-28.

## Summary

| Pick | Why it's the yardstick | Conversation mode on the web? | What to screenshot live |
| --- | --- | --- | --- |
| **Google Translate**: live translate / conversation | Widest-used phone conversation translator. Turns switch automatically when the language changes, and there is a face-to-face split view. Closest to Vietglish's hands-free mode. | **No.** Conversation is in the app only. The web has a mic and a Listen button. | `translate.google.com` (mic, Listen, language bar) plus the help pages |
| **Apple Translate**: Conversation tab | Best example of chat bubbles for two speakers on a phone, with Auto Translate (hands-free), Face to Face view and a Play button. Closest to Vietglish's bubble list. | **No.** iPhone app only. | The Apple Support guide page, which includes an image of the Conversation tab |
| **Microsoft Translator**: split-screen | One mic per language, press and hold, with each person's half of the screen turned to face them. Closest to Vietglish's hold-to-talk. | **No.** App only. The multi-device mode has been retired. | The Microsoft Translator apps page (split-screen images) and `bing.com/translator` |

Backup pick: **DeepL Voice for In-Person Conversations** runs "on iOS, Android, and on the web", and its face-to-face mode splits the screen. It is sold through sales and a trial, so it is hard to screenshot without an account ([product](https://www.deepl.com/en/products/voice), [conversations](https://www.deepl.com/en/products/voice/deepl-voice-for-conversations)). Note that `deepl.com/translator` itself shows no mic or listen control in its text ([translator](https://www.deepl.com/en/translator)).

---

## 1. Google Translate (live translate / conversation)

**Why it's a good yardstick**
- It does the same job as Vietglish's hands-free mode. Live translate's **"Conversation"** mode reads: "Translations play out loud on your phone speakers or headphones. Take turns speaking." It also offers **"Text only"** ("Read translations. No audio plays.") and **"Listening"** (headphones). ([Android help](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DAndroid))
- Turns switch without a tap: "The microphone automatically detects when one language stops and the other language starts." ([Android help](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DAndroid))
- In **Face to face**, "each speaker can view the transcription and translation of each of their own languages on each half of the screen." It has a **Speak** icon to pause or resume and **Close** (X) to exit. ([Android help](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DAndroid))
- On iOS, **Custom settings** offers "text only, speaker, or headphones (if connected)", and "Listening" is greyed out when no headphones are connected. ([iOS help](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DiOS))

**Links**
- Product page: https://translate.google.com/intl/en/about/ (has "Have a conversation" and "Translate speech simultaneously". Its only images are an illustration and store badges, with no screenshot of conversation mode.)
- Conversation help: [Android](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DAndroid), [iOS](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DiOS), [Computer](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DDesktop)
- Web, live: **https://translate.google.com**. Conversation mode is **app-only**: "You can't talk and translate at the same time on Google Translate for the web" ([Computer help](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DDesktop)). The web offers a **Microphone** button (alt text "Speak", click **Stop** to finish), a **Listen** button, and a speed setting of Normal, Slow or Slower in Settings. Mic input does not auto-detect the language and works best in Chrome ([web speech help](https://support.google.com/translate/answer/6142468?hl=en&co=GENIE.Platform%3DDesktop)).
- Store listings with conversation screenshots: [Google Play](https://play.google.com/store/apps/details?id=com.google.android.apps.translate), [App Store](https://apps.apple.com/us/app/google-translate/id414706506)

**Screenshot recipe**
1. Open `https://translate.google.com/?sl=vi&tl=en&op=translate` in Chrome.
2. Open DevTools, then the device toolbar (Ctrl/Cmd+Shift+M). Set **Responsive** to **390 × 844** and capture with "Capture screenshot". Then set it to **1440 × 900** and capture again.
3. For dark mode, go to DevTools → ⋮ → More tools → **Rendering** → *Emulate CSS media feature prefers-color-scheme* → `dark`, then reload and capture both widths. If the page doesn't change, it doesn't follow the system theme; note that and keep the light captures only.
4. Capture three states: empty, text entered (Listen visible), and mic active (click the mic and allow it; the listening state is shown).
5. Capture the Android help page the same way at both widths. Its page header has an "Enable Dark Mode" option.
6. Headless alternative: `npx playwright screenshot --viewport-size=390,844 --color-scheme=dark "<url>" out.png`

**Patterns to borrow**
- **One primary mic:** a single large mic button that becomes **Stop** while listening ([web help](https://support.google.com/translate/answer/6142468?hl=en&co=GENIE.Platform%3DDesktop)). In Vietglish, "Translate mode" plus a separate talk button means two controls compete for the main action.
- **States:** Speak doubles as pause/resume, so playback can be stopped from one place. Output choices are named by outcome ("Text only", "Conversation", "Listening") rather than by mechanism ([Android help](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DAndroid)).
- **Speaker identification:** language decides the turn, and face-to-face gives each person their own half of the screen.
- **Language switching:** a single language bar with a **Swap languages** button. Each language is labelled "Live & Text" to show what it supports ([Android help](https://support.google.com/translate/answer/6142474?hl=en&co=GENIE.Platform%3DAndroid)).

## 2. Apple Translate (Conversation)

**Why it's a good yardstick**
- Typed and spoken lines appear as chat bubbles from both sides, as in Vietglish's bubble list. The help page has an image of the Conversation tab ([conversation guide](https://support.apple.com/guide/iphone/translate-in-person-conversations-n4pjjxr31uel/ios)).
- **More Options** has **Play translations** (speak automatically), **Auto Translate** (no mic tap; the iPhone "detects when you start and stop speaking", which is the same idea as Vietglish's hands-free mode), and **Detect Language** ([conversation guide](https://support.apple.com/guide/iphone/translate-in-person-conversations-n4pjjxr31uel/ios)).
- **View → Face to Face** shows each person the conversation from their own side ([conversation guide](https://support.apple.com/guide/iphone/translate-in-person-conversations-n4pjjxr31uel/ios)).
- Spoken input uses the **Listen** button and output uses the **Play** button. Touch and hold Play to change the speed ([conversation guide](https://support.apple.com/guide/iphone/translate-in-person-conversations-n4pjjxr31uel/ios)).
- Live Translation with AirPods also shows the dialogue on the iPhone. It needs AirPods 4 (ANC) or Pro 2/3 and an Apple Intelligence iPhone, and is not available in the EU ([conversation guide](https://support.apple.com/guide/iphone/translate-in-person-conversations-n4pjjxr31uel/ios)).

**Links**
- Product listing: https://apps.apple.com/us/app/translate/id1514844618 (rate-limited when fetched; open it in a browser to see the screenshots)
- Conversation help: https://support.apple.com/guide/iphone/translate-in-person-conversations-n4pjjxr31uel/ios
- Language picker and swap: tap the languages to choose; the **Language Swap** button switches them. The tab bar has **Translate, Camera, Conversation** ([translate guide](https://support.apple.com/guide/iphone/translate-text-voice-and-conversations-iphd74cb450f/ios)).
- **App-only:** neither guide mentions a web version. Screenshot the conversation guide's image and the App Store screenshots instead.

**Screenshot recipe**
1. Open the conversation guide URL above in Chrome. Use the device toolbar at **390 × 844** and **1440 × 900**, and scroll to the Conversation image before capturing.
2. For dark mode, emulate `prefers-color-scheme: dark` as for Google and record whether the support site changes. The guide pages don't mention a theme.
3. Capture the App Store listing at both widths for the iPhone screenshot carousel.
4. If an iPhone is available, capture Translate → Conversation in Light and Dark appearance (Settings → Display & Brightness). Capture it idle, during Listen, with Auto Translate on, and in Face to Face.

**Patterns to borrow**
- **One primary mic:** a single **Listen** button at the bottom centre. Auto Translate makes it optional rather than adding a second button.
- **States:** hands-free mode is a menu option inside the conversation, not a separate screen or setting. Playback controls sit on each bubble (Play, with hold for speed), which matches Vietglish's tap-to-replay.
- **Speaker identification:** side and alignment of the bubbles show who spoke, and Face to Face turns each half towards its reader.
- **Language switching:** two language names you can tap, plus a Swap button, always at the top.

## 3. Microsoft Translator (split-screen conversation)

**Why it's a good yardstick**
- Split-screen has **one mic per language**: "Tap the icon with 2 microphones", then "Press and hold the microphone icon and say the sentence", and "The translation will be pronounced." This is Vietglish's hold-to-talk, but with a button for each person ([Android help](https://www.microsoft.com/en-us/translator/help/android/)).
- On iOS the main screen offers a **"microphone with stars"** (auto-detect; tap "end" to close) or **"2 microphone icons"** (press the one nearest your language). There is a speaker icon under each translation ([iOS help](https://www.microsoft.com/en-us/translator/help/ios/)).
- In auto mode, "The maximum duration for each speaker is 20 seconds." Split-screen is not available offline ([Android help](https://www.microsoft.com/en-us/translator/help/android/)).
- Split view lets each person read "the translation on their side by flipping one half of the screen". **Multi-device conversation "has been retired"** ([App Store](https://apps.apple.com/us/app/microsoft-translator/id1018949559)).

**Links**
- Product page with split-screen images: https://www.microsoft.com/en-us/translator/apps/ (alt text includes "Translator app's split-screen feature shown on a mobile device" and "...showing the Translator app in conversation mode")
- Help: [Android](https://www.microsoft.com/en-us/translator/help/android/), [iOS](https://www.microsoft.com/en-us/translator/help/ios/). The old `/help/conversation/` page returns 404.
- Store listing: https://apps.apple.com/us/app/microsoft-translator/id1018949559
- Web: **https://www.bing.com/translator** loads live, but it has no conversation mode. Its text shows a Listen control, and no mic label could be confirmed. **Conversation is app-only.**

**Screenshot recipe**
1. Capture the apps page at **390 × 844** and **1440 × 900** and scroll to the split-screen and conversation-mode images. Repeat with `prefers-color-scheme: dark` emulated.
2. Capture `bing.com/translator?from=vi&to=en` at both widths, light and emulated dark, for the language bar and Listen control.
3. Capture the App Store listing at both widths for the split-screen screenshots.

**Patterns to borrow**
- **One primary mic:** when the two people can't be told apart automatically, give each language its own clearly labelled hold button rather than a mode toggle. Vietglish's "Hold to force English" is a weaker version of this.
- **States:** a hard cap on how long each turn can last in auto mode, and offline features turned off with a clear message.
- **Speaker identification:** position on the screen *is* the speaker (top half versus bottom half, one turned to face the other person). Colour is not needed.
- **Language switching:** tap the target language name to open the picker ([iOS help](https://www.microsoft.com/en-us/translator/help/ios/)).

---

## Cross-app takeaways for Vietglish

1. **One obvious primary action.** All three put a single mic at the bottom centre. Hands-free is an option on that same screen (Apple's Auto Translate, Google's automatic turn-taking), not a second master switch. Vietglish currently has a "Translate mode" switch and a talk button.
2. **Name states by what they do for the user.** Use labels like Text only, Conversation, Play translations, and make the mic button itself change (Mic → Stop). Don't rely on a status line alone.
3. **Speaker turns.** All three show whose turn it is by **position** (side of the bubble, or half of the screen). None documents colour as the signal. Vietglish's voiceprint names are richer than anything these apps offer; show them as a label on each bubble, and keep position as the main cue.
4. **Language switching.** Two language names you can tap, plus a Swap button, permanently at the top. Vietglish's "Vietglish ▾" screen menu should read as a language pair (e.g. "Vietnamese ⇄ English").
5. **Face-to-face view.** All three (plus DeepL) offer a split screen turned towards the other person, so the phone can lie flat between two people. This is worth considering for Vietglish's main use mid-conversation.

## Gaps

- None of the vendors' text documents the exact listening animation, error states or colours. These have to be read from screenshots or a device.
- The DeepL Voice help centre returned 403. Apple's App Store listing was rate-limited when fetched.
