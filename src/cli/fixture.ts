import { createServer } from 'node:http';
import { FIXTURE_PAGE, FIXTURE_PRIVACY } from '../server/fixture/html.js';

const port = Number(process.env.PORT || 4099);
const server = createServer((request, response) => {
  const url = request.url || '/';
  if (url.startsWith('/privacy')) {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(FIXTURE_PRIVACY);
    return;
  }
  response.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'set-cookie': 'rh_session=1; HttpOnly; SameSite=Lax; Path=/',
  });
  response.end(FIXTURE_PAGE);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Fixture site at http://127.0.0.1:${port}/`);
  console.log('Scan it with REDHANDED_ALLOW_PRIVATE=1 npm run dev');
});
