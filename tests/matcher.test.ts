import { describe, expect, it } from 'vitest';
import { isTrackingCookie } from '../src/server/scan/cookies';
import { registrableDomain, sameParty } from '../src/server/security/domain';
import { matchTracker } from '../src/server/trackers/matcher';

describe('tracker matcher', () => {
  it('matches known tracker hosts and subdomains', () => {
    expect(matchTracker('https://www.google-analytics.com/g/collect?v=2')?.company).toBe('Google Analytics');
    expect(matchTracker('https://region1.google-analytics.com/g/collect')?.company).toBe('Google Analytics');
    expect(matchTracker('https://static.hotjar.com/c/hotjar.js')?.category).toBe('Session Replay');
    expect(matchTracker('https://connect.facebook.net/en_US/fbevents.js')?.company).toBe('Meta Pixel');
    expect(matchTracker('https://www.googletagmanager.com/gtm.js?id=GTM-TEST')?.category).toBe('Tag Manager');
  });

  it('requires the pixel path on facebook.com and ignores ordinary facebook pages', () => {
    expect(matchTracker('https://www.facebook.com/tr?id=1&ev=PageView')?.id).toBe('meta-pixel-tr');
    expect(matchTracker('https://www.facebook.com/sharer.php')).toBeNull();
  });

  it('does not treat CDNs, lookalike hosts, or fonts as trackers', () => {
    expect(matchTracker('https://fonts.googleapis.com/css?family=Inter')).toBeNull();
    expect(matchTracker('https://fonts.gstatic.com/s/inter.woff')).toBeNull();
    expect(matchTracker('https://notgoogle-analytics.com/collect')).toBeNull();
    expect(matchTracker('https://google-analytics.com.evil.example/g/collect')).toBeNull();
    expect(matchTracker('https://www.google.com/search?q=privacy')).toBeNull();
  });

  it('matches path-scoped bot protection and classifies consent tools as unscored', () => {
    expect(matchTracker('https://www.google.com/recaptcha/api.js')?.category).toBe('Bot Protection');
    const consent = matchTracker('https://cdn.cookielaw.org/scripttemplates/otSDKStub.js');
    expect(consent?.company).toBe('OneTrust');
    expect(consent?.risk).toBe('none');
  });

  it('knows tracking cookie names and party boundaries', () => {
    expect(isTrackingCookie('_ga')).toBe(true);
    expect(isTrackingCookie('_ga_ABC123')).toBe(true);
    expect(isTrackingCookie('_fbp')).toBe(true);
    expect(isTrackingCookie('rh_session')).toBe(false);
    expect(isTrackingCookie('theme')).toBe(false);
    expect(registrableDomain('www.example.co.in')).toBe('example.co.in');
    expect(registrableDomain('shop.example.com')).toBe('example.com');
    expect(sameParty('www.example.com', '.example.com')).toBe(true);
    expect(sameParty('example.com', 'doubleclick.net')).toBe(false);
  });
});
