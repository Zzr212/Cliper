import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyYouTubeAuthState,
  isValidOAuthTokens,
  normalizeCookieInput,
} from './youtubeAuth';

test('isValidOAuthTokens validates complete OAuth2 token payloads', () => {
  assert.equal(
    isValidOAuthTokens({
      access_token: 'ya29.a0AfH6SMBxTestTokenValue',
      refresh_token: '1//0gTestRefreshTokenValue',
      expiry_date: '2026-12-01T00:00:00.000Z',
    }),
    true
  );
  assert.equal(isValidOAuthTokens({ access_token: 'short', refresh_token: '123', expiry_date: '' }), false);
  assert.equal(isValidOAuthTokens(null), false);
});

test('normalizeCookieInput normalizes header, JSON export, and Netscape cookies.txt', () => {
  assert.equal(
    normalizeCookieInput('Cookie: SID=abc123; SAPISID=xyz_999; HSID=hello'),
    'SID=abc123; SAPISID=xyz_999; HSID=hello'
  );

  assert.equal(
    normalizeCookieInput(
      JSON.stringify([
        { name: 'SID', value: 'val1' },
        { name: 'LOGIN_INFO', value: 'val2' },
      ])
    ),
    'SID=val1; LOGIN_INFO=val2'
  );

  assert.equal(
    normalizeCookieInput(
      '# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t1800000000\tSID\tnetscapeVal\n.youtube.com\tTRUE\t/\tTRUE\t1800000000\tPREF\ttz=UTC'
    ),
    'SID=netscapeVal; PREF=tz=UTC'
  );

  assert.equal(normalizeCookieInput('not a valid cookie string'), null);
  assert.equal(normalizeCookieInput('   '), null);
});

test('classifyYouTubeAuthState prioritizes proxy, oauth, cookie, then none', () => {
  assert.equal(
    classifyYouTubeAuthState({ hasOAuthTokens: true, hasCookie: true, hasProxyUrl: true }),
    'proxy'
  );
  assert.equal(
    classifyYouTubeAuthState({ hasOAuthTokens: true, hasCookie: true, hasProxyUrl: false }),
    'oauth'
  );
  assert.equal(
    classifyYouTubeAuthState({ hasOAuthTokens: false, hasCookie: true, hasProxyUrl: false }),
    'cookie'
  );
  assert.equal(
    classifyYouTubeAuthState({ hasOAuthTokens: false, hasCookie: false, hasProxyUrl: false }),
    'none'
  );
});
