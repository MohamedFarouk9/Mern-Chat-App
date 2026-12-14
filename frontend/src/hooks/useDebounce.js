import { useState, useEffect } from 'react';

/**
 * Debounces a fast-changing value (e.g., user search input) to avoid firing
 * redundant API calls on every keystroke.
 *
 * @template T
 * @param {T} value - Input value to debounce.
 * @param {number} [delayMs=300] - Debounce delay in milliseconds.
 * @returns {T} Stabilized debounced value.
 */
export function useDebounce(value, delayMs = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debouncedValue;
}
