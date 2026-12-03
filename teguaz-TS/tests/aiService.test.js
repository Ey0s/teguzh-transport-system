import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

test('AI health proxy reaches an IPv4-bound module when configured with localhost', async () => {
  let requestPath = '';
  const server = createServer((request, response) => {
    requestPath = request.url;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ status: 'success', models_ready: true }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const previousUrl = process.env.AI_MODULE_URL;
  process.env.AI_MODULE_URL = `http://localhost:${server.address().port}`;
  try {
    const { aiService } = await import('../src/services/aiService.js');
    const health = await aiService.checkHealth();
    assert.equal(requestPath, '/health');
    assert.equal(health.status, 'success');
    assert.equal(health.models_ready, true);
  } finally {
    if (previousUrl === undefined) delete process.env.AI_MODULE_URL;
    else process.env.AI_MODULE_URL = previousUrl;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
