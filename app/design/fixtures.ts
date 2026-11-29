// Development only: sample acts and scenes for the /design previews, relative to "now" so the
// date groups (Today, Yesterday, Previous 7 days…) always have something in them.

import type { Act, SceneSummary } from "@/lib/history";

const DAY = 86_400_000;
const HOUR = 3_600_000;

export function fixtures(now: number): { acts: Act[]; scenes: SceneSummary[] } {
  const ago = (ms: number) => now - ms;
  const acts: Act[] = [
    {
      id: "a1",
      name: "Lan's family",
      language: "vi",
      emoji: "🍜",
      color: "terracotta",
      notes: "My girlfriend's family. Call her mum cô, I'm cháu. Her dad is chú.",
      onlyTwo: true,
      createdAt: ago(60 * DAY),
      lastActivityAt: ago(20 * 60_000),
      archivedAt: null,
      sceneCount: 7,
    },
    {
      id: "a2",
      name: "Hanoi market",
      language: "vi",
      emoji: "🛵",
      color: "jade",
      notes: "Stall holders. Polite but casual, I'm a customer.",
      onlyTwo: true,
      createdAt: ago(40 * DAY),
      lastActivityAt: ago(3 * DAY),
      archivedAt: null,
      sceneCount: 3,
    },
    {
      id: "a3",
      name: "Dadi ji's house",
      language: "hi",
      emoji: "🪔",
      color: "saffron",
      notes: "Partner's grandmother, call her Dadi ji; I'm a man.",
      onlyTwo: false,
      createdAt: ago(50 * DAY),
      lastActivityAt: ago(3 * HOUR),
      archivedAt: null,
      sceneCount: 4,
    },
    {
      id: "a4",
      name: "Clinic visits",
      language: "vi",
      emoji: "🏥",
      color: "sky",
      notes: "Doctors and nurses, formal.",
      onlyTwo: true,
      createdAt: ago(90 * DAY),
      lastActivityAt: ago(45 * DAY),
      archivedAt: ago(40 * DAY),
      sceneCount: 2,
    },
  ];

  const scene = (
    id: string,
    actId: string,
    title: string | null,
    lastLine: string,
    lastLineAt: number,
    lineCount: number,
    extra: Partial<SceneSummary> = {},
  ): SceneSummary => ({
    id,
    actId,
    title,
    titleSource: title ? "auto" : "none",
    lastLine,
    firstLine: lastLine,
    createdAt: lastLineAt - 40 * 60_000,
    lastLineAt,
    lineCount,
    archivedAt: null,
    ...extra,
  });

  const scenes: SceneSummary[] = [
    scene("s1", "a1", "Dinner at Cô Lan's", "Just a small one for me, I'm driving later.", ago(20 * 60_000), 14),
    scene("s2", "a3", "Rajma recipe and chai", "Add the tomatoes once the onions are golden.", ago(3 * HOUR), 22),
    scene("s3", "a1", null, "Are you free tomorrow? Come to the market with me", ago(DAY + 2 * HOUR), 3, {
      firstLine: "Are you free tomorrow? Come to the market with me",
    }),
    scene("s4", "a3", "Planning the Diwali visit", "We'll take the train on Friday morning.", ago(DAY + 6 * HOUR), 31, {
      titleSource: "user",
    }),
    scene("s5", "a2", "Haggling for mangoes", "Two kilos for eighty thousand, final price.", ago(3 * DAY), 18),
    scene("s6", "a1", "Looking at wedding photos", "That's my cousin Minh, he lives in Đà Nẵng.", ago(5 * DAY), 26),
    scene("s7", "a2", "Finding the phở stall", "Go past the flower sellers and turn left.", ago(12 * DAY), 9),
    scene("s8", "a1", "Tết plans with the family", "We'll visit grandma on the second day.", ago(22 * DAY), 40),
    scene("s9", "a1", "Airport pickup", "The flight lands at seven, gate B.", ago(41 * DAY), 12, { archivedAt: ago(11 * DAY) }),
    scene("s10", "a2", "Bargaining for a silk scarf", "This one is real silk, feel it.", ago(36 * DAY), 8, { archivedAt: ago(6 * DAY) }),
    scene("s11", "a4", "Blood test results", "Everything looks normal, come back in six months.", ago(45 * DAY), 16),
    scene("s12", "a4", "Booking a check-up", "Thursday at nine works.", ago(52 * DAY), 6),
  ];
  return { acts, scenes };
}
