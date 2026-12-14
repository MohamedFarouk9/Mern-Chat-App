// Pagination Utility Helpers
// Normalizes page/limit query bounds and formats consistent pagination metadata.

/**
 * Computes safe Mongoose `skip`, capped `limit` (max 100), and normalized `page` number.
 *
 * @param {number | string} [page=1] - Requested 1-based page number.
 * @param {number | string} [limit=20] - Requested items per page (capped at 100).
 * @returns {{ skip: number, limit: number, page: number }} Normalized pagination bounds.
 */
export const getPagination = (page = 1, limit = 20) => {
  const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
  const limitNum = Math.max(1, Math.min(100, parseInt(String(limit), 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  return { skip, limit: limitNum, page: pageNum };
};

/**
 * Wraps query results with standard pagination metadata (`total`, `pages`, `hasNext`, `hasPrev`).
 *
 * @template T
 * @param {T[]} items - Result records for the current page.
 * @param {number} page - Current 1-based page number.
 * @param {number} limit - Page size used.
 * @param {number} total - Total matching records count.
 * @returns {{ items: T[], pagination: { page: number, limit: number, total: number, pages: number, hasNext: boolean, hasPrev: boolean } }}
 */
export const getPaginatedResponse = (items, page, limit, total) => {
  const pages = Math.ceil(total / limit);
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      pages,
      hasNext: page < pages,
      hasPrev: page > 1,
    },
  };
};
