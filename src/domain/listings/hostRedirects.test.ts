import { describe, expect, it } from 'vitest';
import { apexHttpsRedirectUrl, hstsHeaderForHost, isWorkersDevHost } from './hostRedirects';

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

  it('leaves apex https alone', () => {
    expect(apexHttpsRedirectUrl(req('https://aiskimo.com/'))).toBeNull();
  });

  it('applies redirects only for aiskimo.com and www.aiskimo.com', () => {
    expect(apexHttpsRedirectUrl(req('http://aiskimo.com/'))).toBe('https://aiskimo.com/');
    expect(apexHttpsRedirectUrl(req('https://www.aiskimo.com/'))).toBe('https://aiskimo.com/');
    expect(apexHttpsRedirectUrl(req('https://aiskimo.com/'))).toBeNull();
  });

  it('sends HSTS only on aiskimo.com and www.aiskimo.com', () => {
    expect(hstsHeaderForHost('aiskimo.com')).toBe('max-age=31536000');
    expect(hstsHeaderForHost('www.aiskimo.com')).toBe('max-age=31536000');
    expect(hstsHeaderForHost('127.0.0.1')).toBeNull();
    expect(hstsHeaderForHost('localhost')).toBeNull();
    expect(hstsHeaderForHost('aiskimo.example.workers.dev')).toBeNull();
  });

  it('leaves 127.0.0.1 alone even over http', () => {
    expect(apexHttpsRedirectUrl(req('http://127.0.0.1:44951/api/v1/archive'))).toBeNull();
    expect(
      apexHttpsRedirectUrl(
        req('http://127.0.0.1:8787/', { 'x-forwarded-proto': 'http' }),
      ),
    ).toBeNull();
  });

  it('leaves localhost, workers.dev, and version preview hosts alone', () => {
    expect(apexHttpsRedirectUrl(req('http://localhost:8787/'))).toBeNull();
    expect(
      apexHttpsRedirectUrl(req('https://media-hub-api.example.workers.dev/use/programming')),
    ).toBeNull();
    expect(
      apexHttpsRedirectUrl(
        req('http://media-hub-api.example.workers.dev/', { 'x-forwarded-proto': 'http' }),
      ),
    ).toBeNull();
    expect(
      apexHttpsRedirectUrl(
        req('http://abcdef.aiskimo-preview.workers.dev/l/botpress', {
          'x-forwarded-proto': 'http',
        }),
      ),
    ).toBeNull();
    expect(apexHttpsRedirectUrl(req('http://preview.example/use/programming'))).toBeNull();
  });
});
