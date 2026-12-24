import type { PaginatedResult } from '../interfaces/auth-context.interface.js';

export function buildPaginatedResult<T>(
  items: T[],
  page: number,
  limit: number,
  total: number,
): PaginatedResult<T> {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    items,
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page * limit < total,
    hasPreviousPage: page > 1 && total > 0,
  };
}
