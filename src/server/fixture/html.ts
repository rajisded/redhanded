export const FIXTURE_PAGE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Redhanded fixture</title>
  <style>
    body { font-family: Georgia, serif; margin: 40px; background: #f7f4ee; color: #221f1a; }
    #cookie-banner { position: fixed; left: 16px; right: 16px; bottom: 16px; background: #16141f; color: #f4efe6; padding: 16px; display: flex; gap: 12px; align-items: center; justify-content: space-between; }
    button { font: inherit; padding: 8px 14px; }
  </style>
</head>
<body>
  <h1>Fixture shop</h1>
  <p>We use cookies and similar tools on this demo page.</p>
  <p><a href="/privacy">Privacy Policy</a></p>
  <div id="cookie-banner" role="dialog" aria-label="Cookie consent">
    <span>We use cookies for analytics and ads.</span>
    <span>
      <button type="button" id="btn-reject">Reject all</button>
      <button type="button" id="btn-accept">Accept all</button>
    </span>
  </div>
  <script>
    function beacon(url) {
      var img = new Image();
      img.src = url + (url.indexOf('?') === -1 ? '?' : '&') + 't=' + Date.now();
    }
    document.cookie = '_ga=GA1.1.111.222; path=/';
    document.cookie = '_fbp=fb.1.111.222; path=/';
    try { localStorage.setItem('ajs_anonymous_id', 'fixture-user'); } catch (e) {}
    try { sessionStorage.setItem('rh_session_note', 'before-consent'); } catch (e) {}
    beacon('https://www.google-analytics.com/g/collect?v=2&tid=G-TEST&en=page_view');
    beacon('https://www.googletagmanager.com/gtm.js?id=GTM-TEST');
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillText('rh', 2, 12);
      canvas.toDataURL();
    }
    try { void navigator.hardwareConcurrency; } catch (e) {}
    document.getElementById('btn-reject').addEventListener('click', function () {
      beacon('https://www.facebook.com/tr?id=999&ev=PageView');
      beacon('https://connect.facebook.net/en_US/fbevents.js');
    });
    document.getElementById('btn-accept').addEventListener('click', function () {
      beacon('https://www.google-analytics.com/g/collect?v=2&tid=G-TEST&en=accept');
      beacon('https://static.hotjar.com/c/hotjar-1.js');
      beacon('https://www.facebook.com/tr?id=999&ev=PageView');
    });
  </script>
</body>
</html>`;

export const FIXTURE_PRIVACY = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>Privacy Policy</title></head>
<body>
  <h1>Privacy Policy</h1>
  <p>This notice explains the purpose of collection. We collect your personal data to provide the website, answer enquiries, and keep the service secure.</p>
  <p>We share personal data with third parties who act as service providers, including hosting and email delivery vendors.</p>
  <p>You may withdraw consent at any time and request deletion of your personal data by writing to us.</p>
  <p>Grievance Officer: Ananya Sharma, grievance@example.com. Contact the Grievance Officer for any complaint about personal data.</p>
</body>
</html>`;
