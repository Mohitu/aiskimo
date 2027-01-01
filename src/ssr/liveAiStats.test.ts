import { describe, expect, it } from 'vitest';
import { renderLiveAiStatsSection } from '@/ssr/liveAiStats';

describe('live AI stats component', () => {
  it('renders the handoff .st8 band with data-live pointing at visits API', () => {
    const html = renderLiveAiStatsSection();
    expect(html).toContain('class="st8"');
    expect(html).toContain('data-live="/api/trust/visits"');
    expect(html).toContain('Sample data');
    expect(html).toContain('AI agents reading AIskimo');
    expect(html).toContain('data-src="crawlers"');
    expect(html).toContain('Checked before installing');
    expect(html).toContain('Human visits per day');
    expect(html).toContain('data-aa');
    expect(html).toContain('Your tool here');
    expect(html).not.toContain('Front Row');
  });
});
