#!/usr/bin/env node
// CI only. Sends the department results and your player code to the Guildmas score API.
// Whatever happens here (bad code, network, server errors), this script exits 0 so that
// submission problems never turn a push red. Test failures are reported by the department jobs.
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEPARTMENTS } from './departments.mjs';

const DEFAULT_URL = 'https://factory.com/guildmas/api/score';
const PLACEHOLDER = 'PASTE-YOUR-PLAYER-CODE-HERE';
const PLAYER_CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_ATTEMPTS = 3;
const MAX_RETRY_AFTER_SECONDS = 20;
const REQUEST_TIMEOUT_MS = 15_000;
const HELP_URL = 'https://github.com/Factory-AI/north-pole/discussions';

export const PUBLIC_REPO_LINES = [
  '### This repo is public, so your score was not sent',
  '',
  'Anyone can read player.txt in a public repo and score the finale as you. Make the repo private (Settings › General › Danger Zone › Change visibility), then push again. Keep it private until the finale closes on Dec 13 at 9:00 a.m. Pacific (17:00 UTC). Your department tests still ran above.',
];

/**
 * Whether the GitHub event that started this run says the repo is public. A missing or unreadable
 * event file counts as not public, so local runs and odd events still submit.
 * @param {string | undefined} eventPath GITHUB_EVENT_PATH
 * @returns {boolean}
 */
export function repoIsPublic(eventPath) {
  if (!eventPath) return false;
  try {
    return JSON.parse(readFileSync(eventPath, 'utf8'))?.repository?.private === false;
  } catch {
    return false;
  }
}

/**
 * A Guildmas page on the same site as the score API, so a staging run links to staging.
 * @param {string} scoreUrl e.g. https://factory.com/guildmas/api/score
 * @param {string} page e.g. "/board"
 * @returns {string | null}
 */
export function guildmasPage(scoreUrl, page) {
  try {
    const url = new URL(scoreUrl);
    url.pathname = url.pathname.replace(/\/api\/score\/?$/, '') + page;
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Reads the player code out of player.txt: comment lines (#) and blank lines are ignored,
 * the placeholder does not count.
 * @param {string} text contents of player.txt
 * @returns {string | null} the code, or null when none was pasted
 */
export function parsePlayerCode(text) {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#') && line !== PLACEHOLDER);
  return lines[0] ?? null;
}

/**
 * The outcome of a department's test step: "success" or "failure" when the tests ran, "skipped"
 * or "cancelled" when the job broke before reaching them (checkout, Node setup, a cancelled run).
 * Falls back to the job result when the step outcome was not reported.
 * @param {{ result?: string, outputs?: { tests?: string } } | undefined} need
 * @returns {'success' | 'failure' | 'did-not-run'}
 */
export function testOutcome(need) {
  const outcome = need?.outputs?.tests;
  if (outcome === 'success' || outcome === 'failure') return outcome;
  // A step cancelled by the job timeout is a test run that never finished (a hang in the player's code), not a setup problem.
  if (outcome === 'cancelled') return 'failure';
  if (outcome === undefined || outcome === '') return need?.result === 'success' ? 'success' : need?.result === 'failure' ? 'failure' : 'did-not-run';
  return 'did-not-run';
}

/**
 * Maps the GitHub `needs` context to department results. Only passing tests count.
 * @param {Record<string, { result?: string, outputs?: { tests?: string } }>} needs
 * @returns {Record<string, boolean>}
 */
export function resultsFromNeeds(needs) {
  return Object.fromEntries(DEPARTMENTS.map(({ key }) => [key, testOutcome(needs[key]) === 'success']));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function summarize(lines) {
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
    } catch {
      // The summary is a nicety.
    }
  }
}

const OUTCOME_LABELS = { success: 'tests pass', failure: 'tests fail', 'did-not-run': 'did not run (GitHub setup problem, push again)' };

function table(needs, lit) {
  const rows = DEPARTMENTS.map(({ key, name, specialist }) => {
    const onBoard = lit ? lit.includes(key) : null;
    return `| ${name} (${specialist}) | ${OUTCOME_LABELS[testOutcome(needs[key])]} | ${onBoard === null ? '-' : onBoard ? 'lit' : 'not lit'} |`;
  });
  return ['| Department | This push | On the board |', '| --- | --- | --- |', ...rows];
}

/**
 * The message for a 403 from the score service when the finale window is closed. The service
 * answers `{ "error": "not_open", "opens_at": ISO }` before the start and `{ "error": "closed", "closed_at": ISO }` after the end.
 * @param {{ error?: string, opens_at?: string, closed_at?: string } | undefined} json
 * @returns {string[] | null} summary lines, or null when the response is not about the window
 */
export function windowMessage(json) {
  // "Dec 12 at 9:00 a.m. Pacific (17:00 UTC)", the same form the Guildmas site uses.
  const when = (iso) => {
    const date = new Date(iso ?? '');
    if (Number.isNaN(date.getTime())) return null;
    const day = date.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric' });
    const time = date
      .toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' })
      .replace(/\s?AM$/, ' a.m.')
      .replace(/\s?PM$/, ' p.m.');
    return `${day} at ${time} Pacific (${date.toISOString().slice(11, 16)} UTC)`;
  };
  if (json?.error === 'not_open') {
    const opens = when(json.opens_at);
    return ["### The finale isn't open yet", '', `Your push was not scored${opens ? `. The finale opens ${opens}` : ''}. Nothing is wrong with your repo: push again once it is open.`];
  }
  if (json?.error === 'closed') {
    const closed = when(json.closed_at);
    return ['### The finale has ended', '', `Your push was not scored${closed ? `. The finale closed ${closed}` : ''}.`];
  }
  return null;
}

/**
 * Sends the score, retrying network errors and 5xx, and waiting once on a 429.
 * @param {string} url
 * @param {unknown} body
 * @param {(ms: number) => Promise<void>} [wait]
 */
export async function post(url, body, wait = sleep) {
  let last = 'no attempt made';
  let rateLimited = false;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 200) return { ok: true, json: await response.json().catch(() => ({})) };
      if (response.status === 429) {
        // Wait once, at most MAX_RETRY_AFTER_SECONDS, then give up. The limit is per player code and
        // per client address, and the address limit can ask for up to 10 minutes.
        if (rateLimited || attempt === MAX_ATTEMPTS) return { ok: false, status: 429, retryAfter: Number(response.headers.get('retry-after')) };
        rateLimited = true;
        const retryAfter = Number(response.headers.get('retry-after'));
        const seconds = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, MAX_RETRY_AFTER_SECONDS) : 5;
        await wait(seconds * 1000);
        continue;
      }
      if (response.status >= 500) {
        last = `HTTP ${response.status}`;
        if (attempt < MAX_ATTEMPTS) await wait(attempt * 3000);
        continue;
      }
      return { ok: false, status: response.status, json: response.status === 403 ? await response.json().catch(() => ({})) : undefined };
    } catch (error) {
      last = error instanceof Error ? error.name : 'network error';
      if (attempt < MAX_ATTEMPTS) await wait(attempt * 3000);
    }
  }
  return { ok: false, status: null, reason: last };
}

/**
 * The reason shown when the score service still answers 429 after one wait.
 * @param {number | undefined} retryAfterSeconds the Retry-After of the last 429
 * @returns {string}
 */
export function rateLimitedReason(retryAfterSeconds) {
  const when =
    Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? `in about ${Math.ceil(retryAfterSeconds / 60)} min` : 'in a few minutes';
  return `Too many submissions in a short time, from this runner's network or for this player code. Try again ${when}: open this run and choose Re-run jobs › Re-run all jobs, or push again. Your tests are fine.`;
}

/**
 * The summary after a recorded score: the table, a link to the board and, at 4/4, the result card.
 * @param {Record<string, unknown>} needs
 * @param {string[]} lit
 * @param {string} scoreUrl
 * @returns {string[]}
 */
export function scoredLines(needs, lit, scoreUrl) {
  const lines = [`### Score sent: ${lit.length}/${DEPARTMENTS.length} departments lit`, '', ...table(needs, lit)];
  const board = guildmasPage(scoreUrl, '/board');
  if (board) lines.push('', `See the board: ${board}`);
  const result = guildmasPage(scoreUrl, '/result');
  if (result && lit.length === DEPARTMENTS.length) {
    lines.push('', `Christmas, shipped. Get your result card at ${result} and share it with #AdventOfDroid.`);
  }
  return lines;
}

async function main() {
  // Before player.txt is read: a code in a public repo is already exposed, so it must not score.
  if (repoIsPublic(process.env.GITHUB_EVENT_PATH)) {
    summarize(PUBLIC_REPO_LINES);
    return;
  }
  let text = '';
  try {
    text = readFileSync(new URL('../player.txt', import.meta.url), 'utf8');
  } catch {
    // Treated like an empty file below.
  }
  const code = parsePlayerCode(text);
  if (code === null) {
    summarize([
      '### No player code yet, skipping the score',
      '',
      'Paste your player code into `player.txt`, commit and push. Your department tests still ran above.',
    ]);
    return;
  }
  if (!PLAYER_CODE_PATTERN.test(code)) {
    summarize(['### player.txt does not look like a player code, skipping the score', '', 'It should contain only the code from your Guildmas ticket, with no quotes or spaces.']);
    return;
  }
  // Mask before anything else can print it.
  console.log(`::add-mask::${code}`);

  let needs = {};
  try {
    needs = JSON.parse(process.env.NEEDS_JSON ?? '{}');
  } catch {
    // No results means every department counts as failed.
  }
  const results = resultsFromNeeds(needs);
  const url = process.env.SCORE_API_URL?.trim() || DEFAULT_URL;
  const body = {
    player_code: code,
    repo: process.env.GITHUB_REPOSITORY ?? '',
    sha: process.env.GITHUB_SHA ?? '',
    run_id: process.env.GITHUB_RUN_ID ?? '',
    results,
  };

  if (process.env.SUBMIT_DRY_RUN === '1') {
    summarize(['Dry run, not sending:', JSON.stringify({ ...body, player_code: '***' })]);
    return;
  }

  const outcome = await post(url, body);
  if (outcome.ok) {
    const lit = Array.isArray(outcome.json.lit) ? outcome.json.lit : [];
    summarize(scoredLines(needs, lit, url));
    return;
  }
  const closedLines = outcome.status === 403 ? windowMessage(outcome.json) : null;
  if (closedLines) {
    summarize([...closedLines, '', ...table(needs, null)]);
    return;
  }
  const reasons = {
    400: `The score service rejected the request. This is unexpected: ask for help at ${HELP_URL} and include the link to this run.`,
    404: 'The score service does not know this player code. Check that player.txt holds exactly the code from your Guildmas ticket.',
    429: rateLimitedReason(outcome.retryAfter),
  };
  const why = reasons[outcome.status] ?? `The score service could not be reached (${outcome.status ?? outcome.reason}). Your tests are fine; push again in a bit.`;
  summarize(['### Score not recorded', '', why, '', ...table(needs, null)]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.log('Score submission hit an unexpected error and was skipped.');
  });
}
