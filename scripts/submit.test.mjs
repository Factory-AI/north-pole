import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PUBLIC_REPO_LINES, guildmasPage, post, rateLimitedReason, repoIsPublic, scoredLines, windowMessage } from './submit.mjs';

test('before the start: says the finale is not open and when it opens, in Pacific and UTC', () => {
  const lines = windowMessage({ error: 'not_open', opens_at: '2026-12-12T17:00:00Z' });
  assert.equal(lines[0], "### The finale isn't open yet");
  assert.match(lines.join('\n'), /Your push was not scored\. The finale opens Dec 12 at 9:00 a\.m\. Pacific \(17:00 UTC\)/);
});

test('after the end: says the finale has ended and when it closed, in Pacific and UTC', () => {
  const lines = windowMessage({ error: 'closed', closed_at: '2026-12-13T17:00:00Z' });
  assert.equal(lines[0], '### The finale has ended');
  assert.match(lines.join('\n'), /Your push was not scored\. The finale closed Dec 13 at 9:00 a\.m\. Pacific \(17:00 UTC\)/);
});

test('an afternoon time reads p.m.', () => {
  const lines = windowMessage({ error: 'closed', closed_at: '2026-12-13T23:30:00Z' });
  assert.match(lines.join('\n'), /Dec 13 at 3:30 p\.m\. Pacific \(23:30 UTC\)/);
});

test('a missing or invalid time still gives a clear message', () => {
  assert.match(windowMessage({ error: 'not_open' }).join('\n'), /Your push was not scored\. Nothing is wrong with your repo/);
  assert.match(windowMessage({ error: 'closed', closed_at: 'soon' }).join('\n'), /Your push was not scored\.$/);
});

test('other 403 bodies are not treated as the finale window', () => {
  assert.equal(windowMessage({ error: 'forbidden' }), null);
  assert.equal(windowMessage(undefined), null);
});

function eventFile(contents) {
  const path = join(mkdtempSync(join(tmpdir(), 'submit-test-')), 'event.json');
  writeFileSync(path, contents);
  return path;
}

test('a public repo is detected from the GitHub event', () => {
  assert.equal(repoIsPublic(eventFile(JSON.stringify({ repository: { private: false } }))), true);
});

test('the public-repo message says to keep the repo private until the finale closes', () => {
  assert.match(PUBLIC_REPO_LINES.join('\n'), /Keep it private until the finale closes on Dec 13 at 9:00 a\.m\. Pacific \(17:00 UTC\)/);
});

test('a private repo, a missing event or an unreadable event still submits', () => {
  assert.equal(repoIsPublic(eventFile(JSON.stringify({ repository: { private: true } }))), false);
  assert.equal(repoIsPublic(eventFile(JSON.stringify({}))), false);
  assert.equal(repoIsPublic(eventFile('not json')), false);
  assert.equal(repoIsPublic(undefined), false);
  assert.equal(repoIsPublic(join(tmpdir(), 'no-such-event.json')), false);
});

test('Guildmas pages are linked on the same site as the score API', () => {
  assert.equal(guildmasPage('https://factory.com/guildmas/api/score', '/board'), 'https://factory.com/guildmas/board');
  assert.equal(guildmasPage('https://staging.example.com/guildmas/api/score/?x=1', '/result'), 'https://staging.example.com/guildmas/result');
  assert.equal(guildmasPage('not a url', '/board'), null);
});

const needs = { wrapping: { result: 'success' }, 'night-shift': { result: 'success' }, village: { result: 'success' }, 'naughty-list': { result: 'failure' } };

test('a recorded score links to the board', () => {
  const lines = scoredLines(needs, ['wrapping', 'night-shift', 'village'], 'https://factory.com/guildmas/api/score');
  assert.equal(lines[0], '### Score sent: 3/4 departments lit');
  assert.ok(lines.includes('See the board: https://factory.com/guildmas/board'));
  assert.ok(!lines.join('\n').includes('/guildmas/result'));
});

test('4 of 4 adds the result card link', () => {
  const lines = scoredLines(needs, ['wrapping', 'night-shift', 'village', 'naughty-list'], 'https://factory.com/guildmas/api/score');
  assert.equal(lines[0], '### Score sent: 4/4 departments lit');
  assert.match(lines.join('\n'), /Christmas, shipped\. Get your result card at https:\/\/factory\.com\/guildmas\/result and share it with #AdventOfDroid\./);
});

test('a 429 says how many minutes to wait, rounded up, and how to re-run', () => {
  assert.match(rateLimitedReason(600), /Try again in about 10 min: open this run and choose Re-run jobs › Re-run all jobs, or push again\./);
  assert.match(rateLimitedReason(601), /in about 11 min/);
  assert.match(rateLimitedReason(45), /in about 1 min/);
});

test('a 429 without a usable Retry-After still says to try again', () => {
  for (const value of [undefined, Number.NaN, 0, -5]) assert.match(rateLimitedReason(value), /Try again in a few minutes:/);
});

async function postWith(responses) {
  const realFetch = globalThis.fetch;
  const statuses = [...responses];
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    const { status, retryAfter } = statuses.shift();
    return new Response(status === 200 ? '{"lit":[]}' : '', { status, headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) } });
  };
  try {
    return { outcome: await post('https://example.test/guildmas/api/score', {}, async () => {}), calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('a 429 on the last attempt, after server errors, is reported as rate limited, not as an outage', async () => {
  const { outcome, calls } = await postWith([{ status: 503 }, { status: 503 }, { status: 429, retryAfter: 600 }]);
  assert.equal(calls, 3);
  assert.equal(outcome.status, 429);
  assert.equal(outcome.retryAfter, 600);
});

test('a first 429 waits once and the retry can still score', async () => {
  const { outcome, calls } = await postWith([{ status: 429, retryAfter: 1 }, { status: 200 }]);
  assert.equal(calls, 2);
  assert.equal(outcome.ok, true);
});
