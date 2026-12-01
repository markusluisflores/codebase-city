// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HomeGallery } from '@/components/HomeGallery';
import type { GalleryCard } from '@/lib/gallery-cards';

afterEach(cleanup);

const card = (owner: string, name: string, on = '2026-11-01'): GalleryCard => ({
  owner,
  name,
  language: 'TypeScript',
  analysedOn: on,
  live: false,
  rects: [],
});

describe('HomeGallery', () => {
  it('renders a "Featured repos" and a "Recently analysed" section, each an h2 with its own list', () => {
    render(
      <HomeGallery
        featured={[card('a', 'one'), card('a', 'two')]}
        recent={[card('b', 'three', '2026-12-01')]}
      />,
    );
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual(['Featured repos', 'Recently analysed']);
    const featured = screen.getByRole('region', { name: 'Featured repos' });
    const recent = screen.getByRole('region', { name: 'Recently analysed' });
    expect(within(featured).getAllByRole('link')).toHaveLength(2);
    expect(within(featured).getByRole('link', { name: /a\/one/ })).toBeTruthy();
    expect(within(recent).getAllByRole('link')).toHaveLength(1);
    expect(within(recent).getByText('2026-12-01')).toBeTruthy();
  });

  it('keeps the order within each group', () => {
    render(
      <HomeGallery
        featured={[card('a', 'z'), card('a', 'b')]}
        recent={[card('c', 'y'), card('c', 'a')]}
      />,
    );
    const names = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(names).toEqual(['/r/a/z', '/r/a/b', '/r/c/y', '/r/c/a']);
  });

  it('shows no "Recently analysed" heading when there are no visitor analyses', () => {
    render(<HomeGallery featured={[card('a', 'one')]} recent={[]} />);
    expect(screen.queryByText('Recently analysed')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Featured repos',
    ]);
  });

  it('shows only Recently analysed when nothing is featured', () => {
    render(<HomeGallery featured={[]} recent={[card('b', 'x')]} />);
    expect(screen.queryByText('Featured repos')).toBeNull();
    expect(screen.getByRole('region', { name: 'Recently analysed' })).toBeTruthy();
  });

  it('shows the empty state, with no group headings, only when there are no cards at all', () => {
    render(<HomeGallery featured={[]} recent={[]} />);
    expect(screen.getByText(/no repos in the gallery yet/i)).toBeTruthy();
    expect(screen.queryByText('Featured repos')).toBeNull();
    expect(screen.queryByText('Recently analysed')).toBeNull();
  });

  it('has no "Live" label on any card, and every card keeps its date', () => {
    const live = { ...card('b', 'x', '2026-12-02'), live: true };
    render(<HomeGallery featured={[{ ...card('a', 'one'), live: true }]} recent={[live]} />);
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.getByText('2026-11-01')).toBeTruthy();
    expect(screen.getByText('2026-12-02')).toBeTruthy();
  });
});
