import { useRef, useState } from 'react';
import { Send, Smile, Paperclip, X, Reply, Pencil, FileText } from 'lucide-react';
import { useMessageComposer } from '../../hooks/useMessageComposer';
import { EmojiPopover } from './EmojiPopover';
import { cn } from '../../core/utils/cn';

/**
 * Slim Message Composer Presenter (SRP).
 * Delegates optimistic send, OfflineOutbox queuing, file validation, and typing timers
 * to `useMessageComposer`. Supports drag-and-drop attachments and Shift+Enter newlines.
 */
export const MessageInput = () => {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef(null);

  const {
    content,
    attachment,
    submitting,
    inputRef,
    draftRecipient,
    selectedConv,
    replyingTo,
    editingMessage,
    clearComposerContext,
    handleTyping,
    handleSelectFile,
    clearAttachment,
    handleSubmit,
    appendEmoji,
  } = useMessageComposer();

  if (!selectedConv && !draftRecipient) return null;

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      clearComposerContext();
      setShowEmojiPicker(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      setShowEmojiPicker(false);
      handleSubmit();
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleSelectFile(file);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'px-4 py-3 bg-[var(--bg-card)] border-t border-[var(--border)] shrink-0 relative transition-colors',
        dragging && 'bg-[var(--primary-light)] border-[var(--primary)]'
      )}
    >
      {/* Reply / Edit Context Banner */}
      {(replyingTo || editingMessage) && (
        <div className="max-w-4xl mx-auto mb-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {editingMessage ? (
              <Pencil size={14} className="text-[var(--primary)] shrink-0" />
            ) : (
              <Reply size={14} className="text-[var(--primary)] shrink-0" />
            )}
            <span className="font-semibold text-[var(--primary)] shrink-0">
              {editingMessage ? 'Editing message:' : 'Replying to:'}
            </span>
            <span className="truncate text-[var(--text-secondary)]">
              {(editingMessage || replyingTo)?.content || 'Attachment'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearComposerContext();
              if (editingMessage) handleTyping('');
            }}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Pending Attachment Preview Pill */}
      {attachment && (
        <div className="max-w-4xl mx-auto mb-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {attachment.isImage && attachment.previewUrl ? (
              <img
                src={attachment.previewUrl}
                alt={attachment.file.name}
                className="w-9 h-9 rounded-lg object-cover shrink-0"
              />
            ) : (
              <FileText size={16} className="text-[var(--primary)] shrink-0" />
            )}
            <span className="truncate font-medium text-[var(--text-primary)]">
              {attachment.file.name}
            </span>
            <span className="text-[11px] text-[var(--text-muted)] shrink-0">
              ({Math.round(attachment.file.size / 1024)} KB)
            </span>
          </div>
          <button
            type="button"
            onClick={clearAttachment}
            className="text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {showEmojiPicker && <EmojiPopover onSelect={appendEmoji} />}

      <form
        onSubmit={(e) => {
          setShowEmojiPicker(false);
          handleSubmit(e);
        }}
        className="flex items-end gap-2.5 max-w-4xl mx-auto"
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            handleSelectFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach file or image (max 5MB, or drag & drop)"
          className="p-3 text-[var(--text-muted)] hover:text-[var(--primary)] hover:bg-[var(--primary-light)] rounded-full transition-colors cursor-pointer"
        >
          <Paperclip size={18} />
        </button>

        <div className="flex-1 relative bg-[var(--bg-surface)] border border-[var(--border)] rounded-2xl flex items-end shadow-sm focus-within:border-[var(--primary)] transition-colors">
          <button
            type="button"
            onClick={() => setShowEmojiPicker((s) => !s)}
            title="Insert Emoji"
            className="p-3 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors cursor-pointer"
          >
            <Smile size={20} />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            value={content}
            onChange={(e) => handleTyping(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              draftRecipient
                ? `Message @${draftRecipient.username}...`
                : 'Type a message... (Enter to send, Shift+Enter for newline)'
            }
            className="w-full max-h-32 resize-none bg-transparent border-none focus:outline-none py-3 pr-4 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)]"
          />
        </div>

        <button
          type="submit"
          disabled={(!content.trim() && !attachment) || submitting}
          className="p-3.5 bg-[var(--primary)] text-white rounded-full hover:bg-[var(--primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md active:scale-95 cursor-pointer"
        >
          <Send
            size={18}
            className={content.trim() ? 'translate-x-0.5 -translate-y-0.5' : ''}
          />
        </button>
      </form>
    </div>
  );
};
