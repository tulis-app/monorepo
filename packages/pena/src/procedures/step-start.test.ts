import { describe, expect, it } from "vitest";
import { tagSentence } from "../language/tag-tokens.js";
import type { Token } from "../language/tokens.js";
import { prepareDoc } from "../prepare/prepare-doc.js";
import { sentenceTags } from "../prepare/sentence-tags.js";
import {
  BOLD_COMMAND_VERBS,
  STEP_COMMAND_WORDS,
  stepStart,
} from "./step-start.js";

function stepOf(text: string): ReturnType<typeof stepStart> {
  const doc = prepareDoc("1. " + text + "\n", "markdown");
  if (doc.kind !== "prepared") {
    throw new Error("not prepared");
  }
  const sentence = doc.blocks[0]?.sentences[0];
  if (sentence === undefined) {
    throw new Error("no sentence");
  }
  return stepStart(sentence.tokens, sentenceTags(sentence), doc.parsed.source);
}

function tokenOf(text: string, kind: Token["kind"], at: number): Token {
  return {
    text,
    kind,
    placeholder: undefined,
    maskedStart: at,
    maskedEnd: at + text.length,
    source: { start: at, end: at + text.length },
  };
}

/** Builds "w1 w2 ... wN, select it" style tokens directly. */
function leadInTokens(count: number): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  for (let i = 0; i < count; i += 1) {
    tokens.push(tokenOf("on", "word", at));
    at += 3;
  }
  tokens.push(tokenOf(",", "punctuation", at));
  at += 2;
  tokens.push(tokenOf("select", "word", at));
  at += 7;
  tokens.push(tokenOf("it", "word", at));
  return tokens;
}

describe("stepStart", () => {
  it("does not judge a sentence with only symbols and punctuation", () => {
    const tokens = [tokenOf(">", "symbol", 0), tokenOf(".", "punctuation", 2)];
    expect(stepStart(tokens, tagSentence(tokens), "")).toBeUndefined();
  });

  it("judges a sentence that is only a number", () => {
    const tokens = [tokenOf("3", "number", 0)];
    expect(stepStart(tokens, tagSentence(tokens), "")).toBe("other");
  });

  it.each([
    ["a lead-in of exactly 12 counting tokens still counts", 12, "imperative"],
    ["a lead-in of 13 counting tokens does not count", 13, "other"],
  ] as const)("%s", (_label, count, expected) => {
    const tokens = leadInTokens(count);
    expect(stepStart(tokens, tagSentence(tokens), "")).toBe(expected);
  });

  it("holds the listed step command words", () => {
    expect([...STEP_COMMAND_WORDS].join(" ")).toBe(
      "commit exec force-push hover provision query reset retry separate ssh toggle tail grant browse uncordon",
    );
  });

  it("holds the listed bold command verbs", () => {
    expect([...BOLD_COMMAND_VERBS].join(" ")).toBe(
      "add assign choose compare configure confirm connect create decide define delete disable enable ensure identify install migrate navigate plan prepare register remove restart upgrade validate verify",
    );
  });
});

describe("a command at the start", () => {
  it.each([
    // A base verb, and a word from the tagger's own verb list.
    "Install the agent.",
    // A command and a colon is not a label.
    "Run:",
    "Check network latency between the PDC agent and Tempo.",
    // A step command word the tagger reads as a noun.
    "Toggle the setting to **On**.",
    "Query `x`.",
    // A verb the tagger reads wins over the noun phrase check.
    "Check boxes appear next to each row.",
    "Never share the key.",
    "Never commit `x` to the repository.",
    "always back up the data.",
    // A command word after "never", and one right before a verb.
    "Never query the table.",
    "Retry failed records.",
  ])("imperative: %s", (text) => {
    expect(stepOf(text)).toBe("imperative");
  });

  it.each([
    "The kubelet transitions the Pod into a terminal phase.",
    "`kubectl` is installed.",
    "Clicking **Save** applies the change.",
    // A noun phrase with its own verb: not the base form, or after a plural.
    "Query parameters are passed in the URL.",
    "Reset tokens expire after one hour.",
    "Never again will it fail.",
    // An adjective and a name inside the noun phrase, and a longer phrase.
    "Query slow requests fail.",
    "Query Prometheus metrics are stored.",
    "Reset password tokens expire after one hour.",
    "Never `x`.",
  ])("other: %s", (text) => {
    expect(stepOf(text)).toBe("other");
  });
});

describe("a command after a label or a lead-in", () => {
  it.each([
    "Optional: Select **Remember me**.",
    // A lead-in of one word.
    "Next, configure the runner.",
    // The third comma is the last one tried.
    "In A, B, C, select **Save**.",
    "Optional: Never share the key.",
    "In the left sidebar, select **Settings** > **CI/CD**.",
    "On the left sidebar, under **Settings**, select **General**.",
    "To inspect the full metadata file, exec into the container:",
    "Under Repository Settings, carefully add the key.",
  ])("imperative: %s", (text) => {
    expect(stepOf(text)).toBe("imperative");
  });

  it.each([
    "Optional: The setting is ignored.",
    "Optional:",
    "Meanwhile, the log shows why.",
    // A label is a word, and a lead-in needs a word after its comma.
    "`x`: restart the server.",
    "If it fails, `x`.",
    // Only a comma ends a lead-in, not the colon after a bold label.
    "**Patient Communication**: Build automated reminders for patient engagement",
  ])("other: %s", (text) => {
    expect(stepOf(text)).toBe("other");
  });

  it("needs a command after the adverb", () => {
    expect(
      stepOf("Under Repository Settings, manually the key."),
    ).toBeUndefined();
  });
});

describe("a command in bold", () => {
  it.each([
    // A listed bold command verb, after the link target is dropped.
    "**[Review the plan](#plan)** if you need it.",
    "**[Plan cutover and rehearsal][ref]** Then wait.",
    "**Configure Loki**",
    // Underscore bold that carries on in lowercase.
    "__Review the plan__ if you need it.",
    "**Inspect selective sync** on the site.",
    // A determiner or code in the bold.
    "**Inspect the sync.** Then wait.",
    "**Inspect `sync`.** Then wait.",
    // A pronoun, a preposition further in, and italics inside the bold.
    "**Inspect sync yourself.** Then wait.",
    "**Inspect selective sync in Geo.** Then wait.",
    "**_Review_ the plan.**",
  ])("imperative: %s", (text) => {
    expect(stepOf(text)).toBe("imperative");
  });

  it.each([
    "**Inspect selective sync** Then wait.",
    "**Inspect selective sync**",
    "**Inspect sync.** Then wait.",
    "**Review** the plan.",
    "**The plan** is ready.",
    "**Frame sequence numbers.**",
    // A hyphen or an apostrophe keeps one word, so the bold is only a label.
    "**Add-ons**",
    "**Plan's**",
    "**[Inspect sync][ on the page].** Then wait.",
    // Words in a link target are not part of the bold.
    '**[Inspect sync](a.md "the page").** Then wait.',
    // A noun phrase with its own verb, inside the bold.
    "**Query parameters are in the URL.**",
  ])("other: %s", (text) => {
    expect(stepOf(text)).toBe("other");
  });
});

describe("scene-setting steps are not judged", () => {
  it("knows every opening word and every modal", () => {
    const opening =
      "if when whenever once after before while unless until by for in on under with without depending since as because although though where to at during from within upon given assuming";
    const modals = "can could may might must should will would";
    const judged = [
      ...opening.split(" ").map((word) => `${word} it, the log shows why.`),
      ...modals.split(" ").map((word) => `You ${word} restart it.`),
    ].filter((text) => stepOf(text) !== undefined);
    expect(judged).toEqual([]);
  });

  it.each([
    // One for each opening word of a lead-in that gives no command.
    "If it fails, the log shows why.",
    "By default, Medplum will send a welcome email to the new user.",
    "For alerting, the timeout defined in the Grafana configuration file takes precedence.",
    "When your trial expires, your account's default plan enrollment will be a Starter plan.",
    "After submission, a confirmation popup appears.",
    "Once migration is successful, you can choose to forever hide the API keys page.",
    "In the preceding output, you can see that the service has several endpoints.",
    // More from real docs.
    "If you're using the [Kerberos integration](x.md), you must also publish your Kerberos port (for example, `8443`).",
    "If you are signed into multiple Google accounts, you will be prompted to choose one.",
    "For metrics with multiple dimensions, you can split and filter the returned metrics.",
    "You can expose the Pod IP through an environment variable via the container definition.",
    "By clicking on `Sign in`, you will be redirected to AWS and asked to log in if you haven't already.",
    "After reindexing the database, the version must be refreshed for all affected collations.",
    "You can also check that the token works by making an API call yourself.",
    "If successful, the secondary site is now promoted to the primary site.",
    // "You" and a modal, with "also" or "then" between.
    "You must restart it.",
    "You also should restart it.",
    "You then can restart it.",
    // Only three commas are tried as the end of a lead-in.
    "In A, B, C, D, select **Save**.",
  ])("undefined: %s", (text) => {
    expect(stepOf(text)).toBeUndefined();
  });

  it.each([
    "If it fails the log shows why.",
    "You now can restart it.",
    "You restart it.",
    "We must restart it.",
  ])("other: %s", (text) => {
    expect(stepOf(text)).toBe("other");
  });
});

/** Sentences from real docs. */
const REAL_IMPERATIVE: readonly string[] = [
  "Hover over the **Field** field.",
  "Hover your cursor over the panel `x`.",
  "Hover the cursor over the element name `x`.",
  "Toggle between **One** and **Two** navigation.",
  "Reset the log level to `info` for now.",
  "Query the list of Pods `x`.",
  "Exec into the ckan pod as above",
  "Commit (save) the file.",
  "Retry only failed records after correcting the data or mapping.",
  "Separate successful, rejected, skipped, and quarantined records.",
  "Provision a production-like environment if you don't already have one.",
  "Provision New Application Infrastructure:",
  "SSH into a Rails node on your primary site, and execute the command below:",
  "Force-push the branch to your fork:",
  "Set evaluation to run every 1 minute.",
  "Set custom timing:",
  "Clear browser cache and cookies",
  "**[Define the booking lifecycle](#booking-and-changes).** Choose immediate booking now.",
  "**Leave `disablePostDeployMigrations` as is.** The previous minor version is gone.",
  "**[Plan recurring visits, waitlists, and reminders](#recurring-visits-waitlists-and-reminders)** if your workflow needs them.",
  "**Investigate the alert** to determine if it's a real vulnerability.",
  "**Confirm Acknowledgements/Consents/Notifications**",
  "**Add Visit Details**",
  "**Enable enhanced mode.** `enhanced=true` if the sender supports it.",
  "**[Assign administration](#administration).** Decide who manages users.",
  "**[Define role permissions](#role-permissions).** Choose resource types.",
  "**Compare code state.** Check the commit and branch used by the job.",
  "**[Plan cutover and rehearsal](#cutover-and-rehearsal).** Decide when write authority changes.",
  "**[Plan value-based contracts](#how-will-value-based-contracts-work)** if you operate under capitation or risk-based arrangements.",
  "**Prepare the target project.** Create the project first.",
  "**Identify the owners.** List who approves changes.",
  "Under Repository Settings, manually add to your GitLab project deploy key repo.",
  "In the left sidebar, select **Settings**.",
  "If an index already exists, delete the existing index.",
  "Review logs in `/var/log/grafana` (or your configured log location).",
  "Check MySQL error logs for additional details.",
  "Check Tempo server logs for any errors related to streaming.",
  "Select Allow non-administrators access to the performance bar.",
  "Select Require fine-grained personal access tokens after a specific date.",
  "Copy OpenSSH host keys from the primary site.",
  "Review namespace creation processes",
  "Click View channel details.",
  "In the **General pipelines** section, select Allow Git push requests to the repository.",
  "Check ClickHouse is running:",
  "Update column values (for example, `x`).",
  "Run Grafana following installation instructions for your operating system.",
  "**Save the `ProjectMembership`.** The custom quota takes effect immediately on subsequent requests made by that member.",
  "**Disable selective synchronization** on the secondary site you plan to promote.",
  "Always back up the data.",
];

const REAL_OTHER: readonly string[] = [
  "Optional.",
  "(Optional) Filter by service name.",
  "Skip inviting members to the group.",
  "Preview the changes with a review app.",
  "Nudge Argo to sync the changes more quickly",
  "Then update your snapshot config:",
  "Now upload the **Data** xml files:",
  "Deploying the changes to the app",
  "Please send us your feedback",
  "In Argo CD select the `a` application and click `b` now.",
  "For **Name** only: Enter the **First** and **Last**.",
  "Resource Discovery: Scans all resource types in the source project",
  "Applicability: Evaluates FHIRPath expressions in `x` conditions here.",
  "The environment ID is in the URL: `x`.",
  "Under **Settings**:",
  "In the dialog:",
  "Permission to perform specific actions at a particular scope here",
  "Changes in CKAN will be immediate.",
  "A new transfer operation will appear below here.",
  "regions and zones are hierarchical: zones are here.",
  "Once the PR is merged and you are happy to proceed to production, manually run the CI job to deploy the change.",
  "Pod A, Pod B and Pod C run on the same node.",
  "Your plan, if you have one, will change.",
  "**Secure Credentials**: Never commit `agent.properties` containing real credentials to version control",
  "**Simplified Infrastructure**: Eliminate the need for site-to-site VPNs",
  "**Frame sequence numbers.** The `1` ahead of `H` is the frame number.",
  "**Model level** (`config`) - overrides project and target settings for a single model.",
];

describe("stepStart on real steps", () => {
  it("reads every real command as imperative", () => {
    expect(
      REAL_IMPERATIVE.filter((text) => stepOf(text) !== "imperative"),
    ).toEqual([]);
  });

  it("reads every other real step as other", () => {
    expect(REAL_OTHER.filter((text) => stepOf(text) !== "other")).toEqual([]);
  });
});
