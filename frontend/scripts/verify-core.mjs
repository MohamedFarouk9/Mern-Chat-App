/**
 * Automated Node ESM Core Unit Test Suite for PulseMesh Frontend
 * Tests domain logic, resilience primitives, SOLID adapters, and strategy registries
 * without requiring a browser DOM.
 */

import assert from 'node:assert/strict';
import {
  CircuitBreaker,
  BREAKER_STATES,
} from '../src/core/resilience/CircuitBreaker.js';
import { OfflineOutbox } from '../src/core/resilience/OfflineOutbox.js';
import { createStorageAdapter } from '../src/core/storage/storageAdapter.js';
import { eventBus, APP_EVENTS } from '../src/core/events/eventBus.js';
import {
  AUDIT_CATEGORIES,
  logAudit,
  getAuditEntries,
  clearAuditEntries,
  subscribeAudit,
} from '../src/core/audit/auditLogger.js';
import {
  resolveMessageStrategy,
  registerMessageStrategy,
} from '../src/core/patterns/messageRenderStrategy.js';
import { createLocalWorkspaceAdapter } from '../src/services/api/workspaceAdapter.js';
import { createLocalForumAdapter } from '../src/services/api/forumAdapter.js';
import {
  buildWidgetEmbedSnippet,
  createWidgetEnvelope,
  isValidOrigin,
  parseWidgetEnvelope,
  WIDGET_COMMANDS,
} from '../src/core/widget/widgetBridge.js';

let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log('Running PulseMesh Frontend Core Unit Tests...');

await test('CircuitBreaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED', async () => {
  const breaker = new CircuitBreaker({
    name: 'test-api',
    failureThreshold: 3,
    resetTimeoutMs: 40,
    halfOpenMaxProbes: 1,
  });

  assert.equal(breaker.canExecute().allowed, true);
  assert.equal(breaker.getSnapshot().state, BREAKER_STATES.CLOSED);

  breaker.recordFailure('503');
  breaker.recordFailure('503');
  assert.equal(breaker.getSnapshot().state, BREAKER_STATES.CLOSED);

  const tripped = breaker.recordFailure('503');
  assert.equal(tripped, true);
  assert.equal(breaker.getSnapshot().state, BREAKER_STATES.OPEN);
  assert.equal(breaker.canExecute().allowed, false);

  await new Promise((r) => setTimeout(r, 55));
  assert.equal(breaker.canExecute().allowed, true);
  assert.equal(breaker.getSnapshot().state, BREAKER_STATES.HALF_OPEN);

  breaker.recordSuccess();
  assert.equal(breaker.getSnapshot().state, BREAKER_STATES.CLOSED);
  assert.equal(breaker.getSnapshot().failureCount, 0);
});

await test('storageAdapter handles in-memory fallback, JSON serialization, and removal', () => {
  const store = createStorageAdapter(null);
  store.set('k1', 'hello');
  assert.equal(store.get('k1'), 'hello');

  store.setJson('k2', { count: 42, ok: true });
  assert.deepEqual(store.getJson('k2', {}), { count: 42, ok: true });
  assert.deepEqual(store.getJson('missing', { default: 1 }), { default: 1 });

  store.remove('k1');
  assert.equal(store.get('k1'), null);
});

await test('OfflineOutbox deduplicates by clientMessageId and flushes FIFO safely', async () => {
  const store = createStorageAdapter(null);
  const outbox = new OfflineOutbox(store);

  outbox.enqueue({ clientMessageId: 'm1', payload: { content: 'first' } });
  outbox.enqueue({ clientMessageId: 'm1', payload: { content: 'duplicate' } });
  outbox.enqueue({ clientMessageId: 'm2', payload: { content: 'second' } });
  assert.equal(outbox.size(), 2);

  const delivered = [];
  const res1 = await outbox.flush(async (entry) => {
    if (entry.clientMessageId === 'm2') {
      throw new Error('Temporary outage');
    }
    delivered.push(entry.clientMessageId);
  });

  assert.deepEqual(delivered, ['m1']);
  assert.equal(res1.sentCount, 1);
  assert.equal(res1.remainingCount, 1);

  const res2 = await outbox.flush(async (entry) => {
    delivered.push(entry.clientMessageId);
  });
  assert.equal(res2.sentCount, 1);
  assert.equal(outbox.size(), 0);
});

await test('eventBus delivers payloads and supports isolated unsubscription', () => {
  eventBus.clear();
  const seen = [];
  const unsub = eventBus.on(APP_EVENTS.MESSAGE_RETRY, (p) => seen.push(p));

  eventBus.emit(APP_EVENTS.MESSAGE_RETRY, { id: 'a' });
  unsub();
  eventBus.emit(APP_EVENTS.MESSAGE_RETRY, { id: 'b' });

  assert.deepEqual(seen, [{ id: 'a' }]);
  eventBus.clear();
});

await test('auditLogger maintains ring-buffer cap (200) and notifies subscribers', () => {
  clearAuditEntries();
  let notifiedCount = 0;
  const unsub = subscribeAudit((list) => {
    notifiedCount = list.length;
  });

  for (let i = 0; i < 210; i += 1) {
    logAudit({
      category: AUDIT_CATEGORIES.RESILIENCE,
      action: `EVT_${i}`,
      status: 'info',
    });
  }

  const entries = getAuditEntries();
  assert.equal(entries.length, 200);
  assert.equal(entries[0].action, 'EVT_209');
  assert.equal(notifiedCount, 200);
  unsub();
  clearAuditEntries();
});

await test('messageRenderStrategy resolves defaults and supports OCP custom registration', () => {
  assert.equal(resolveMessageStrategy({ isDeleted: true }).kind, 'deleted');
  assert.equal(resolveMessageStrategy({ imageUrl: 'x.png' }).kind, 'image');
  assert.equal(resolveMessageStrategy({ fileUrl: 'doc.pdf' }).kind, 'file');
  assert.equal(resolveMessageStrategy({ content: 'hi' }).kind, 'text');

  registerMessageStrategy('call_card', {
    kind: 'call_card',
    showText: true,
    showMedia: false,
    allowActions: false,
  });
  assert.equal(resolveMessageStrategy({ messageType: 'call_card' }).kind, 'call_card');
});

await test('workspaceAdapter supports Guild creation, invite joining, members, and channel feeds', async () => {
  const adapter = createLocalWorkspaceAdapter();
  const initialGuilds = await adapter.getGuilds();
  assert.equal(initialGuilds.length >= 2, true);

  const created = await adapter.createGuild({
    name: 'Distributed Systems Lab',
    description: 'Benchmarks',
  });
  assert.equal(created.guild.shortName, 'DS');
  assert.equal(created.channels.length, 2);

  const joined = await adapter.joinGuildByInvite('PULSEMESH-ENG');
  assert.equal(joined.guild._id, 'guild-eng');

  const members = await adapter.getGuildMembers('guild-eng');
  assert.equal(members.length > 0, true);

  const msg = await adapter.sendChannelMessage({
    channelId: created.channels[0]._id,
    senderName: 'Mohamed',
    senderHandle: 'mohamed',
    content: 'Hello guild!',
  });
  assert.equal(msg.content, 'Hello guild!');

  await assert.rejects(() => adapter.joinGuildByInvite('ab'), /at least 4/);
});

await test('forumAdapter ranks Hot (ZSET) vs Latest threads, tags, upvotes, and comments', async () => {
  const forum = createLocalForumAdapter();
  const initial = await forum.listPosts({ channelId: 'ch-eng-redis', sort: 'hot' });
  assert.equal(initial.length >= 2, true);

  const created = await forum.createPost({
    channelId: 'ch-eng-redis',
    title: 'Phase 6 Widget Benchmarks',
    content: 'Measuring isolated /embed load speed.',
    tags: ['widget', 'perf'],
    authorName: 'Mohamed',
    authorHandle: 'mohamed',
  });
  assert.equal(created.tags.includes('widget'), true);

  const latestList = await forum.listPosts({ channelId: 'ch-eng-redis', sort: 'latest' });
  // Pinned threads (`fp-1`) remain pinned on top; newly created unpinned post leads the rest
  assert.equal(latestList[0].isPinned, true);
  assert.equal(latestList[1]._id, created._id);

  const byTag = await forum.listPosts({ channelId: 'ch-eng-redis', tag: 'widget' });
  assert.equal(byTag.length, 1);
  assert.equal(byTag[0]._id, created._id);

  const toggled = await forum.toggleUpvote(created._id);
  assert.equal(toggled.upvoteCount, 0);

  const comment = await forum.addComment({
    postId: created._id,
    content: 'Great benchmark writeup!',
    authorName: 'Sara',
    authorHandle: 'sara_eng',
  });
  assert.equal(comment.content, 'Great benchmark writeup!');
});

await test('widgetBridge validates origins, wraps envelopes, and drops spoofed host origins', () => {
  assert.equal(isValidOrigin('https://portfolio.dev'), true);
  assert.equal(isValidOrigin('javascript:alert(1)'), false);
  assert.equal(isValidOrigin('*'), false);

  const env = createWidgetEnvelope(WIDGET_COMMANDS.OPEN, { key: 'demo' }, 'pulsemesh-host');
  const accepted = parseWidgetEnvelope(
    { origin: 'https://portfolio.dev', data: env },
    'https://portfolio.dev'
  );
  assert.equal(accepted?.type, WIDGET_COMMANDS.OPEN);

  const spoofed = parseWidgetEnvelope(
    { origin: 'https://evil.attacker', data: env },
    'https://portfolio.dev'
  );
  assert.equal(spoofed, null);

  const snippet = buildWidgetEmbedSnippet({ widgetKey: 'room-1' });
  assert.equal(snippet.includes('data-widget-key="room-1"'), true);
});

console.log(`PHASE5C_CORE_UNIT_TESTS_OK (${passed} suites passed)`);
