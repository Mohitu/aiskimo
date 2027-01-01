import { describe, expect, it } from 'vitest';
import {
  MONETISATION_MOCKS,
  renderHowWeMakeMoneyMock,
  renderLockedDeepReviewMock,
  renderPricingMock,
  renderSponsoredHomeMock,
  renderUnlockedDeepReviewMock,
} from '@/ssr/monetisationMock';

describe('monetisation mockups', () => {
  it('covers all five screens with EXAMPLE labels and no em dashes', () => {
    expect(MONETISATION_MOCKS).toHaveLength(5);
    for (const mock of MONETISATION_MOCKS) {
      const html = mock.render();
      expect(html).toContain('Example data');
      expect(html).toContain('EXAMPLE');
      expect(html).not.toMatch(/\u2014/);
    }
  });

  it('locked page shows unlock paths and maker package', () => {
    const html = renderLockedDeepReviewMock();
    expect(html).toContain('1');
    expect(html).toContain('credit');
    expect(html).toContain('US$2');
    expect(html).toContain('5');
    expect(html).toContain('US$10');
    expect(html).toContain('x402');
  });

  it('unlocked report includes required sections and stale marker', () => {
    const html = renderUnlockedDeepReviewMock();
    for (const s of [
      'Permissions and data flow',
      'Dependencies and supply chain',
      'Prompt-injection and tool-poisoning tests',
      'Privacy and terms',
      'Hosting and data residency',
      'Incident history',
      'Prioritised fix list',
      'Locked · maker package',
      'user-commissioned report (5 credits, report only)',
      'Stale after 90 days',
    ]) {
      expect(html).toContain(s);
    }
  });

  it('pricing lists packs, team, agents and sponsorship', () => {
    const html = renderPricingMock();
    expect(html).toContain('US$5');
    expect(html).toContain('12');
    expect(html).toContain('US$20');
    expect(html).toContain('US$29');
    expect(html).toContain('300');
    expect(html).toContain('Front Row');
    expect(html).toContain('US$3');
  });

  it('home sponsorship is labelled and separated from rankings', () => {
    const html = renderSponsoredHomeMock();
    expect(html).toContain('Sponsored');
    expect(html).toContain('Front Row');
    expect(html).toContain('Featured');
    expect(html).toContain('Not sponsored');
  });

  it('money page states score independence', () => {
    const html = renderHowWeMakeMoneyMock();
    expect(html).toContain('Scores are not for sale');
    expect(html).toContain('never enters rankings');
  });
});
