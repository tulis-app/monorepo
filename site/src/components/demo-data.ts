// What the drawn editor on the Demo page shows: one page from the practice
// docs, and the flags Tulis raises on it.

/** Text with a flag on it. `fixed` is what Apply puts in its place. */
interface Flagged {
  text: string;
  level: "strong" | "hint";
  fixed?: string;
}

interface Line {
  /** A list number, which the editor colours. */
  number?: string;
  heading?: boolean;
  /** The line the chosen flag is on. */
  chosen?: boolean;
  parts: (string | Flagged)[];
}

const text = (...parts: Line["parts"]): Line => ({ parts });
const step = (number: string, ...parts: Line["parts"]): Line => ({
  number,
  parts,
});
const heading = (marks: string, words: Flagged | string): Line => ({
  heading: true,
  parts: [marks, words],
});
const blank = text();

export const lines: Line[] = [
  heading("# ", { text: "Reset An Access Token", level: "strong" }),
  blank,
  text(
    "An access token lets a script upload files to a Ruang (a team's shared",
  ),
  text(
    "workspace) in Jendela (your team's file sharing service). Reset it if it leaks.",
  ),
  blank,
  heading("## ", { text: "Before You Begin", level: "strong" }),
  blank,
  text(
    "Make sure that you can ",
    { text: "login", level: "hint", fixed: "log in" },
    " to Jendela and that your scripts can be paused.",
  ),
  blank,
  heading("## ", "Reset the token"),
  blank,
  step("1. ", "Open your profile menu."),
  {
    ...step(
      "2. ",
      {
        text: 'Select "Settings"',
        level: "strong",
        fixed: "Select **Settings**",
      },
      ".",
    ),
    chosen: true,
  },
  step("3. ", {
    text: "Open **Access tokens**",
    level: "strong",
    fixed: "Open **Access tokens**.",
  }),
  step("4. ", "Select **Reset** beside the old token."),
  step("5. ", "Copy the new token and store it in your password manager."),
  blank,
  text({
    text: "**Note:** Jendela shows the new token only once.",
    level: "strong",
  }),
  blank,
  heading("## ", "Update your scripts"),
  blank,
  text(
    "Replace the old token in each script. Jendela sends you an ",
    { text: "e-mail", level: "hint", fixed: "email" },
    " that",
  ),
  text("confirms the change."),
  blank,
  text({
    text: "Ask a Ruang admin for access if you can't see **Access tokens**.",
    level: "hint",
    fixed: "If you can't see **Access tokens**, ask a Ruang admin for access.",
  }),
];

interface Flag {
  name: string;
  place: string;
  details: string[];
  /** Still there after Apply. */
  stays?: boolean;
  chosen?: boolean;
}

const allDocs = (count: number): string =>
  `Used in: ${String(count)} of ${String(count)} docs (all doc types)`;

export const flags: Flag[] = [
  {
    name: "Page title case",
    place: "Strong · line 1",
    details: [
      "You wrote: Title case",
      "House style: Sentence case",
      allDocs(11),
    ],
    stays: true,
  },
  {
    name: "Lower heading case",
    place: "Strong · line 6",
    details: [
      "You wrote: Title case",
      "House style: Sentence case",
      allDocs(12),
    ],
    stays: true,
  },
  {
    name: "Wording: Login (verb)",
    place: "Hint · line 8",
    details: ['You wrote: "login"', 'House style: "log in"', allDocs(5)],
  },
  {
    name: "UI label format",
    place: "Strong · line 13",
    details: ["You wrote: Quotes", "House style: Bold", allDocs(12)],
    chosen: true,
  },
  {
    name: "Step end punctuation",
    place: "Strong · line 14",
    details: ["You wrote: No punctuation", "House style: Period", allDocs(12)],
  },
  {
    name: "Note syntax",
    place: "Strong · line 18",
    details: [
      "You wrote: Paragraph label (**Note:**)",
      "House style: GitHub alert (> [!NOTE])",
      allDocs(12),
    ],
    stays: true,
  },
  {
    name: "Wording: Email",
    place: "Hint · line 22",
    details: ['You wrote: "e-mail"', 'House style: "email"', allDocs(8)],
  },
  {
    name: "Common sentence pattern",
    place: "Hint · line 25",
    details: [
      "You wrote: Ask a Ruang admin for access if you can't see **Access tokens**.",
      "Suggestion: If you can't see **Access tokens**, ask a Ruang admin for access.",
      "Used in: 9 docs",
    ],
  },
];

/** One change in the preview: text kept, taken out, or put in. */
export type Change = { keep: string } | { out: string } | { in: string };

export const changes: Change[][] = [
  [
    { keep: "Make sure that you can " },
    { out: "login" },
    { in: "log in" },
    { keep: " to Jendela and that your scripts can be paused." },
  ],
  [
    { keep: "2. Select " },
    { out: '"Settings"' },
    { in: "**Settings**" },
    { keep: "." },
  ],
  [{ keep: "3. Open **Access tokens**" }, { in: "." }],
  [
    { keep: ". Jendela sends you an " },
    { out: "e-mail" },
    { in: "email" },
    { keep: " that" },
  ],
  [
    { out: "Ask a Ruang admin for access if you can't see **Access tokens**." },
    { in: "If you can't see **Access tokens**, ask a Ruang admin for access." },
  ],
];
