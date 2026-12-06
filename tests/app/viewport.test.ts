import { describe, expect, it, vi } from 'vitest';

// Vitest runs in node, where next/font/google throws outside the Next build.
vi.mock('next/font/google', () => ({
  Fira_Sans: () => ({ variable: 'sans' }),
  Fira_Code: () => ({ variable: 'mono' }),
}));

describe('root layout viewport', () => {
  it('covers the notch so env(safe-area-inset-*) has real values, and leaves zoom alone', async () => {
    const { viewport } = await import('@/app/layout');
    expect(viewport).toMatchObject({ viewportFit: 'cover' });
    expect(viewport).not.toHaveProperty('userScalable');
    expect(viewport).not.toHaveProperty('maximumScale');
    expect(viewport).not.toHaveProperty('width');
    expect(viewport).not.toHaveProperty('initialScale');
  });
});
