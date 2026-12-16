import { memo } from 'react';
import { cn } from '../../core/utils/cn';

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-11 h-11 text-sm',
  xl: 'w-20 h-20 text-xl',
};

const DOT_CLASSES = {
  sm: 'w-2.5 h-2.5',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
  xl: 'w-4 h-4',
};

/**
 * Reusable Memoized User Avatar with initials fallback and optional presence indicator.
 * Eliminates duplicated avatar/initials/status-dot markup across 6+ components.
 *
 * @param {object} props
 * @param {string | null} [props.src] - Avatar image URL.
 * @param {string} [props.firstName]
 * @param {string} [props.lastName]
 * @param {string} [props.username]
 * @param {'sm' | 'md' | 'lg' | 'xl'} [props.size='md']
 * @param {boolean} [props.showStatus=false]
 * @param {boolean} [props.isOnline=false]
 * @param {string} [props.statusBorderClass='border-[var(--bg-card)]']
 * @param {string} [props.className]
 */
export const UserAvatar = memo(
  ({
    src,
    firstName = '',
    lastName = '',
    username = '',
    size = 'md',
    showStatus = false,
    isOnline = false,
    statusBorderClass = 'border-[var(--bg-card)]',
    className,
  }) => {
    const initials =
      `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() ||
      username?.slice(0, 2).toUpperCase() ||
      'PM';

    return (
      <div className={cn('relative shrink-0', SIZE_CLASSES[size], className)}>
        {src ? (
          <img
            src={src}
            alt={username || firstName || 'Avatar'}
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <div className="w-full h-full rounded-full bg-[var(--primary)] text-white font-bold flex items-center justify-center">
            {initials}
          </div>
        )}

        {showStatus && (
          <span
            className={cn(
              'absolute bottom-0 right-0 rounded-full border-2',
              DOT_CLASSES[size],
              statusBorderClass,
              isOnline ? 'bg-[var(--online)]' : 'bg-[var(--offline)]'
            )}
          />
        )}
      </div>
    );
  }
);

UserAvatar.displayName = 'UserAvatar';
