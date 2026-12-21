import { describe, expect, it } from 'vitest';
import { analyzePolicyText, findPolicyLink, htmlToText } from '../src/server/dpdp/check';
import { FIXTURE_PRIVACY } from '../src/server/fixture/html';
import { escapeHtml } from '../src/server/report/escape';

describe('DPDP policy checker', () => {
  it('finds the practical notice signals and leaves retention missing', () => {
    const signals = analyzePolicyText(FIXTURE_PRIVACY);
    expect(signals.grievanceOfficer.found).toBe(true);
    expect(signals.contactEmail.found).toBe(true);
    expect(signals.contactEmail.evidence).toMatch(/grievance@example.com/);
    expect(signals.purposes.found).toBe(true);
    expect(signals.thirdPartySharing.found).toBe(true);
    expect(signals.withdrawal.found).toBe(true);
    expect(signals.retention.found).toBe(false);
  });

  it('ignores script text and empty pages', () => {
    const hidden = analyzePolicyText('<script>retention period stored for 10 years</script><p>Hello</p>');
    expect(hidden.retention.found).toBe(false);
    const empty = analyzePolicyText('   ');
    expect(empty.purposes.found).toBe(false);
    expect(empty.grievanceOfficer.found).toBe(false);
    expect(htmlToText('<b>Grievance Officer</b>')).toBe('Grievance Officer');
  });

  it('picks the privacy policy link and skips cookie settings', () => {
    const chosen = findPolicyLink(
      [
        { href: '/', text: 'Home' },
        { href: '/cookies', text: 'Cookie settings' },
        { href: '/privacy', text: 'Privacy Policy' },
      ],
      'https://shop.example/page',
    );
    expect(chosen).toBe('https://shop.example/privacy');
    expect(findPolicyLink([{ href: '/privacy', text: 'Cookie settings' }], 'https://shop.example/')).toBeNull();
  });

  it('escapes report text', () => {
    expect(escapeHtml(`<script>alert("x")</script>`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  });
});
