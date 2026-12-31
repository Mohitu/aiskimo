import { describe, expect, it } from 'vitest';
import { apexHttpsRedirectUrl, isWorkersDevHost } from './hostRedirects';

function req(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, { headers });
}

describe('hostRedirects', () => {
  it('detects workers.dev preview hosts', () => {
    expect(isWorkersDevHost('media-hub-api.username.workers.dev')).toBe(true);
    expect(isWorkersDevHost('workers.dev')).toBe(true);
    expect(isWorkersDevHost('aiskimo.com')).toBe(false);
    expect(isWorkersDevHost('www.aiskimo.com')).toBe(false);
  });

  it('301s www to apex https preserving path and query', () => {
    expect(apexHttpsRedirectUrl(req('https://www.aiskimo.com/use/programming?page=2'))).toBe(
      'https://aiskimo.com/use/programming?page=2',
    );
    expect(apexHttpsRedirectUrl(req('http://www.aiskimo.com/l/botpress'))).toBe(
      'https://aiskimo.com/l/botpress',
    );
  });

  it('301s http apex to https apex', () => {
    expect(
      apexHttpsRedirectUrl(
        req('http://aiskimo.com/directory', { 'x-forwarded-proto': 'http' }),
      ),
    ).toBe('https://aiskimo.com/directory');
  });

  it('reads cf-visitor scheme when present', () => {
    expect(
      apexHttpsRedirectUrl(
        req('https://aiskimo.com/search?q=mcp', {
          'cf-visitor': '{"scheme":"http"}',
        }),
      ),
    ).toBe('https://aiskimo.com/search?q=mcp');
  });

  it('leaves apex https and workers.dev alone', () => {
    expect(apexHttpsRedirectUrl(req('https://aiskimo.com/'))).toBeNull();
    expect(
      apexHttpsRedirectUrl(req('https://media-hub-api.example.workers.dev/use/programming')),
    ).toBeNull();
    expect(
      apexHttpsRedirectUrl(
        req('http://media-hub-api.example.workers.dev/', { 'x-forwarded-proto': 'http' }),
      ),
    ).toBeNull();
    expect(apexHttpsRedirectUrl(req('http://127.0.0.1:8787/'))).toBeNull();
  });
});
