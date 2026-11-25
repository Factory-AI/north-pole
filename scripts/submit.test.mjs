import assert from 'node:assert/strict';
import { test } from 'node:test';
import { windowMessage } from './submit.mjs';

test('before the start: says the finale is not open and when it opens', () => {
  const lines = windowMessage({ error: 'not_open', opens_at: '2026-12-12T17:00:00Z' });
  assert.equal(lines[0], "### The finale isn't open yet");
  assert.match(lines.join('\n'), /Your push was not scored\. The finale opens Dec 12, 2026, 9:00 AM Pacific time/);
});

test('after the end: says the finale has ended and when it closed', () => {
  const lines = windowMessage({ error: 'closed', closed_at: '2026-12-13T17:00:00Z' });
  assert.equal(lines[0], '### The finale has ended');
  assert.match(lines.join('\n'), /Your push was not scored\. The finale closed Dec 13, 2026, 9:00 AM Pacific time/);
});

test('a missing or invalid time still gives a clear message', () => {
  assert.match(windowMessage({ error: 'not_open' }).join('\n'), /Your push was not scored\. Nothing is wrong with your repo/);
  assert.match(windowMessage({ error: 'closed', closed_at: 'soon' }).join('\n'), /Your push was not scored\.$/);
});

test('other 403 bodies are not treated as the finale window', () => {
  assert.equal(windowMessage({ error: 'forbidden' }), null);
  assert.equal(windowMessage(undefined), null);
});
