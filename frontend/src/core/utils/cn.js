import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merges conditional Tailwind CSS class names cleanly, resolving utility conflicts
 * via `tailwind-merge` while preserving conditional expressiveness via `clsx`.
 *
 * @param {...any} inputs - Class strings, arrays, or conditional objects.
 * @returns {string} Deduplicated Tailwind class string.
 */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
