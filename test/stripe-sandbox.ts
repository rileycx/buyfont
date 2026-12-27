// Explicitly opt in with an isolated sandbox key. No credentials in the buyer process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Stripe from 'stripe';
import { openOrderBook } from 'buyfont/merchant';
import { stripeTestFoundry } from '../examples/stripe-sandbox.mjs';
import { run } from './fixtures/roundtrip.js';

test(
  'Stripe sandbox · one buyer decision, one test payment, verified delivery and replay',
  { timeout: 110000 },
  async (t) => {
    const key = process.env.BUYFONT_STRIPE_TEST_KEY;
    if (!key || key.includes('_live_'))
      throw new Error('Supply a dedicated BUYFONT_STRIPE_TEST_KEY. Never use a live account.');
    const stripe = new Stripe(key, { maxNetworkRetries: 0, timeout: 15000 });
    const test = await stripe.paymentMethods.retrieve('pm_card_visa');
    if (test.livemode !== false) throw new Error('Sandbox required.');
    const dir = await mkdtemp(join(tmpdir(), 'buyfont-sandbox-'));
    const book = await openOrderBook(join(dir, 'seller'));
    let shop: Awaited<ReturnType<typeof stripeTestFoundry>> | undefined;
    let verified = 0,
      duplicates = 0;
    const events =
      'payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled,payment_intent.requires_action';
    const server = createServer(async (req, res) => {
      const signature = req.headers['stripe-signature'];
      if (req.method !== 'POST' || req.url !== '/events' || !shop || typeof signature !== 'string')
        return res.writeHead(400).end();
      try {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          if ((size += chunk.length) > 2_000_000) throw new Error('Event too large');
          chunks.push(chunk);
        }
        const payload = Buffer.concat(chunks);
        const state = await shop.webhook(payload, signature);
        if (state === 'issued') {
          verified++;
          if ((await shop.webhook(payload, signature)) === 'ignored') duplicates++;
        }
        res.writeHead(200).end();
      } catch {
        res.writeHead(500).end();
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const listener = spawn(
      'stripe',
      [
        'listen',
        '--events',
        events,
        '--forward-to',
        'http://127.0.0.1:' + address.port + '/events',
        '--config',
        join(dir, 'stripe.toml'),
      ],
      {
        cwd: dir,
        // npm may launch a shim and a native listener. The test owns both.
        detached: process.platform !== 'win32',
        env: { PATH: process.env.PATH, HOME: dir, XDG_CONFIG_HOME: dir, STRIPE_API_KEY: key },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    t.after(async () => {
      if (listener.pid && listener.exitCode === null && listener.signalCode === null) {
        if (process.platform === 'win32') {
          const cleanup = spawn('taskkill', ['/pid', String(listener.pid), '/T', '/F'], {
            stdio: 'ignore',
          });
          await once(cleanup, 'close').catch(() => listener.kill());
        } else {
          try {
            process.kill(-listener.pid, 'SIGTERM');
          } catch {
            listener.kill();
          }
        }
      }
      listener.stdout.destroy();
      listener.stderr.destroy();
      server.close();
      server.closeAllConnections();
      if (shop) await shop.close().catch(() => {});
      book.close();
      await rm(dir, { recursive: true, force: true });
    });
    const secret = await new Promise<string>((resolve, reject) => {
      let ready = '';
      const timer = setTimeout(() => reject(new Error('Stripe CLI listener timeout.')), 20000);
      const read = (chunk: Buffer) => {
        ready = (ready + chunk.toString()).slice(-8192);
        const value = ready.match(/whsec_[A-Za-z0-9]+/)?.[0];
        if (value) {
          clearTimeout(timer);
          listener.stdout.off('data', read);
          listener.stderr.off('data', read);
          listener.stdout.resume();
          listener.stderr.resume();
          ready = '';
          resolve(value);
        }
      };
      listener.stdout.on('data', read);
      listener.stderr.on('data', read);
      const failed = () => {
        clearTimeout(timer);
        reject(new Error('Check the Stripe CLI installation and sandbox event access.'));
      };
      listener.once('error', failed);
      listener.once('close', failed);
    });
    shop = await stripeTestFoundry(stripe, book, secret);
    await run(t, 'sandbox', shop);
    assert.equal(verified, 1);
    assert.equal(duplicates, 1);
    assert.deepEqual(await shop.testPayments(), [
      { test: true, status: 'succeeded', amount: 6480, currency: 'usd' },
    ]);
  },
);
