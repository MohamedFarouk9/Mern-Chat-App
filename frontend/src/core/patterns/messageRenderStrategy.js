/**
 * Message Rendering Strategy Registry (Open/Closed Principle)
 *
 * Maps message states/types ('deleted', 'image', 'file', 'video', 'text') to rendering
 * descriptors without hardcoding sprawling switch statements inside `MessageBubble.jsx`.
 * New message types (e.g., Phase 4 LiveKit call cards) register via `registerMessageStrategy()`.
 */

/**
 * @typedef {object} MessageStrategy
 * @property {string} kind - Strategy key.
 * @property {boolean} showText - Whether text body should be rendered.
 * @property {boolean} showMedia - Whether image/video/file attachment preview renders.
 * @property {boolean} allowActions - Whether reaction/reply/edit actions are available.
 * @property {string} [fallbackLabel] - Optional fallback caption when body is hidden.
 */

/** @type {Map<string, MessageStrategy>} */
const strategyRegistry = new Map([
  [
    'deleted',
    {
      kind: 'deleted',
      showText: false,
      showMedia: false,
      allowActions: false,
      fallbackLabel: 'This message was deleted',
    },
  ],
  [
    'image',
    {
      kind: 'image',
      showText: true,
      showMedia: true,
      allowActions: true,
    },
  ],
  [
    'video',
    {
      kind: 'video',
      showText: true,
      showMedia: true,
      allowActions: true,
    },
  ],
  [
    'file',
    {
      kind: 'file',
      showText: true,
      showMedia: true,
      allowActions: true,
    },
  ],
  [
    'text',
    {
      kind: 'text',
      showText: true,
      showMedia: false,
      allowActions: true,
    },
  ],
]);

/**
 * Registers or overrides a message rendering strategy (OCP extension point).
 *
 * @param {string} type - Message type identifier.
 * @param {MessageStrategy} strategy - Strategy descriptor.
 * @returns {void}
 */
export function registerMessageStrategy(type, strategy) {
  strategyRegistry.set(type, strategy);
}

/**
 * Resolves the appropriate rendering strategy for a given message object.
 *
 * @param {Record<string, any>} message - Chat message document.
 * @returns {MessageStrategy} Matched strategy descriptor.
 */
export function resolveMessageStrategy(message) {
  if (message?.isDeleted) {
    return strategyRegistry.get('deleted');
  }
  if (message?.imageUrl) {
    return strategyRegistry.get('image');
  }
  if (message?.fileUrl) {
    return strategyRegistry.get('file');
  }
  return (
    strategyRegistry.get(message?.messageType) || strategyRegistry.get('text')
  );
}
