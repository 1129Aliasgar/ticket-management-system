import { BadRequestException } from '@nestjs/common';
import { isMongoId } from 'class-validator';

export function assertMongoId(value: string, label = 'ID'): string {
  if (!isMongoId(value)) {
    throw new BadRequestException(`Invalid ${label}`);
  }

  return value;
}

export function assertMongoIds(values: string[], label = 'ID'): string[] {
  for (const value of values) {
    assertMongoId(value, label);
  }

  return values;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

export function normalizeTags(tags: string[]): string[] {
  const unique = new Set<string>();

  for (const tag of tags) {
    const normalized = normalizeTag(tag);

    if (normalized) {
      unique.add(normalized);
    }
  }

  return [...unique];
}

export function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);

  return slug || 'organization';
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
