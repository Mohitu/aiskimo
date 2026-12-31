import { describe, expect, it } from 'vitest';
import { emptyReport } from '@/domain/trust/aggregate';
import type { DualTrustReport } from '@/domain/trust/types';
import type { Listing } from './types';
import {
  USE_TAGS,
  filterByUseTag,
  indexableUseTags,
  isUseTagIndexable,
  listingMatchesSearch,
  listingUseTags,
  resolveUseTagQuery,
  useTagPath,
  useTagTitle,
} from './useTags';

const scanned = {
  ...emptyReport('2026-06-01T00:00:00.000Z'),
  label: 'caution',
  labelText: 'Caution',
  coverage: 80,
} as DualTrustReport;

function listing(partial: Partial<Listing> & Pick<Listing, 'slug' | 'name'>): Listing {
  return {
    id: partial.id ?? partial.slug,
    slug: partial.slug,
    name: partial.name,
    description: partial.description ?? 'A helpful AI tool description.',
    url: partial.url ?? `https://${partial.slug}.example`,
    kind: partial.kind ?? 'tool',
    categories: partial.categories ?? ['saas'],
    builtWith: partial.builtWith ?? [],
    submittedBy: 'seed',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    host: `${partial.slug}.example`,
    trust: partial.trust,
  };
}

describe('useTags', () => {
  it('maps categories and keywords deterministically', () => {
    const a = listing({
      slug: 'secure-coder',
      name: 'Secure Coder',
      description: 'A coding assistant with security scanning for developers.',
      categories: ['coding', 'security'],
    });
    const first = listingUseTags(a);
    const second = listingUseTags(a);
    expect(first).toEqual(second);
    expect(first).toContain('programming');
    expect(first).toContain('security');
    expect(first.every((t, i) => USE_TAGS.indexOf(t) >= 0 && (i === 0 || USE_TAGS.indexOf(t) > USE_TAGS.indexOf(first[i - 1])))).toBe(
      true,
    );
  });

  it('tags gaming from description text even without a gaming category', () => {
    const g = listing({
      slug: 'play-ai',
      name: 'PlayAI',
      description: 'NPC dialogue and gaming world-building helpers.',
      categories: ['llm'],
    });
    expect(listingUseTags(g)).toContain('gaming');
  });

  it('does not mislabel coding tools as gaming via substring matches', () => {
    const nano = listing({
      slug: 'nanocoder',
      name: 'Nanocoder',
      description: 'A coding agent for developers that writes TypeScript and Python.',
      categories: ['coding'],
    });
    expect(listingUseTags(nano)).toContain('programming');
    expect(listingUseTags(nano)).not.toContain('gaming');

    const endgame = listing({
      slug: 'endgame-docs',
      name: 'Endgame Docs',
      description: 'Documentation search for software engineers.',
      categories: ['saas'],
    });
    expect(listingUseTags(endgame)).not.toContain('gaming');

    const steamGame = listing({
      slug: 'steam-npc',
      name: 'Steam NPC Kit',
      description: 'Build player-facing NPCs for a Unity game.',
      categories: ['llm'],
    });
    expect(listingUseTags(steamGame)).toContain('gaming');
  });

  it('filters and titles /use pages', () => {
    const items = [
      listing({ slug: 'a', name: 'Design Kit', description: 'Figma-friendly design system.', categories: ['design'] }),
      listing({ slug: 'b', name: 'Other', description: 'Generic SaaS.', categories: ['saas'] }),
    ];
    const design = filterByUseTag(items, 'design');
    expect(design.map((l) => l.slug)).toEqual(['a']);
    expect(useTagPath('gaming')).toBe('/use/gaming');
    expect(useTagPath('gaming', 2)).toBe('/use/gaming/page/2');
    expect(useTagTitle('gaming')).toBe('Best AI tools for gaming, ranked by trust score');
  });

  it('indexes /use/<tag> only with ≥3 scanned listings', () => {
    const scannedThree = [1, 2, 3].map((i) =>
      listing({
        slug: `game-${i}`,
        name: `Game ${i}`,
        description: 'AI for gaming studios.',
        categories: ['llm'],
        trust: scanned,
      }),
    );
    const thin = [
      ...scannedThree.slice(0, 2),
      listing({
        slug: 'game-thin',
        name: 'Game thin',
        description: 'gaming helper',
        categories: ['llm'],
        trust: { ...emptyReport(), label: 'not_checked', labelText: 'Not checked' },
      }),
    ];
    expect(isUseTagIndexable(scannedThree, 'gaming')).toBe(true);
    expect(isUseTagIndexable(thin, 'gaming')).toBe(false);
    expect(indexableUseTags(scannedThree)).toContain('gaming');
    expect(indexableUseTags(thin)).not.toContain('gaming');
  });

  it('resolves search queries to tags and matches listings', () => {
    expect(resolveUseTagQuery('Gaming')).toBe('gaming');
    expect(resolveUseTagQuery('customer support')).toBe('customer-support');
    expect(resolveUseTagQuery('xyzzy')).toBeNull();
    const item = listing({
      slug: 'npc',
      name: 'NPC Writer',
      description: 'Dialogue for gaming campaigns.',
      categories: ['llm'],
    });
    expect(listingMatchesSearch(item, 'gaming')).toBe(true);
    expect(listingMatchesSearch(item, 'NPC')).toBe(true);
    expect(listingMatchesSearch(item, 'zendesk')).toBe(false);
  });
});
