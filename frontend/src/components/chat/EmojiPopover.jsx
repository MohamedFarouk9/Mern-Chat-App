const EMOJI_PALETTE = ['😀', '😂', '❤️', '🔥', '👍', '🎉', '🚀', '👏', '🤔', '🙌', '💯', '✨'];

/**
 * Lightweight Quick Emoji Picker Popover.
 * @param {{ onSelect: (emoji: string) => void }} props
 */
export const EmojiPopover = ({ onSelect }) => {
  return (
    <div className="absolute bottom-20 left-6 p-2.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] shadow-xl grid grid-cols-6 gap-1.5 z-20 animate-fade-in">
      {EMOJI_PALETTE.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onSelect(emoji)}
          className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] text-base flex items-center justify-center cursor-pointer"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
};
