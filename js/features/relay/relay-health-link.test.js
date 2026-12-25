// @vitest-environment jsdom

import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildRelayHealthCheckUrl,
  resolveRelayConnectionStatus,
  renderRelayList,
  refreshRelayStatusDots
} from './relay-settings.js';
import { relayStates } from '../../core/relay/relay-state.js';

describe('relay health check link and status dots', () => {
  beforeEach(() => {
    relayStates.clear();
    document.body.innerHTML = '<span id="relayCountBadge"></span><div id="relayList"></div>';
  });

  it('buildRelayHealthCheckUrl normalizes, deduplicates, and encodes valid relay URLs', () => {
    expect(buildRelayHealthCheckUrl([])).toBe('https://nokakoi.com/docs/relays/');
    expect(buildRelayHealthCheckUrl([{ url: 'not-a-relay' }])).toBe('https://nokakoi.com/docs/relays/');

    const url = buildRelayHealthCheckUrl([
      { url: 'wss://yabu.me/' },
      { url: 'wss://nos.lol' },
      { url: 'wss://yabu.me' },
      { url: 'http://invalid.example' },
      'ws://localhost:7777/'
    ]);
    expect(url).toBe(
      'https://nokakoi.com/docs/relays/?relays=' +
      encodeURIComponent('wss://yabu.me,wss://nos.lol,ws://localhost:7777')
    );
  });

  it('resolveRelayConnectionStatus reads pool WebSocket readyState and falls back to relayStates', () => {
    const pool = {
      relays: new Map([
        ['wss://open.example', { ws: { readyState: 1 } }],
        ['wss://connecting.example', { ws: { readyState: 0 } }],
        ['wss://closed.example', { ws: { readyState: 3 } }]
      ])
    };
    const state = { pool };

    expect(resolveRelayConnectionStatus(state, 'wss://open.example/')).toBe('connected');
    expect(resolveRelayConnectionStatus(state, 'wss://connecting.example')).toBe('connecting');
    expect(resolveRelayConnectionStatus(state, 'wss://closed.example')).toBe('disconnected');
    expect(resolveRelayConnectionStatus(state, 'wss://unknown.example')).toBe('unknown');

    relayStates.set('wss://fallback-ok.example', { connected: true });
    relayStates.set('wss://fallback-down.example', { connected: false });
    expect(resolveRelayConnectionStatus(state, 'wss://fallback-ok.example')).toBe('connected');
    expect(resolveRelayConnectionStatus(state, 'wss://fallback-down.example')).toBe('disconnected');
  });

  it('renderRelayList renders status dots and refreshRelayStatusDots updates them in place', () => {
    const state = {
      pool: {
        relays: new Map([
          ['wss://relay.one', { ws: { readyState: 0 } }]
        ])
      }
    };

    renderRelayList([{ url: 'wss://relay.one', read: true, write: true }], state);
    const dot = document.querySelector('#relayList .relay-item .relay-status-dot');
    expect(dot).not.toBeNull();
    expect(dot.classList.contains('relay-status-dot--connecting')).toBe(true);

    state.pool.relays.set('wss://relay.one', { ws: { readyState: 1 } });
    refreshRelayStatusDots(state);
    expect(dot.classList.contains('relay-status-dot--connected')).toBe(true);
    expect(dot.classList.contains('relay-status-dot--connecting')).toBe(false);
  });

  it('marks auth-required/restricted/paid relays as restricted without extra traffic', () => {
    const makeSocket = (readyState = 1) => {
      const listeners = new Map();
      return {
        readyState,
        addEventListener: (type, fn) => listeners.set(type, fn),
        emitMessage: (msg) => {
          const fn = listeners.get('message');
          if (fn) fn({ data: JSON.stringify(msg) });
        }
      };
    };

    const challengeWs = makeSocket(1);
    const optionalAuthWs = makeSocket(1);
    const closedWs = makeSocket(1);
    const state = {
      pool: {
        relays: new Map([
          ['wss://auth.example', { ws: challengeWs, challenge: 'chal-1' }],
          ['wss://optional-auth.example', { ws: optionalAuthWs, challenge: 'chal-2' }],
          ['wss://paid.example', { ws: closedWs }]
        ])
      }
    };

    // AUTHチャレンジのみで EVENT/EOSE 未受信なら restricted
    expect(resolveRelayConnectionStatus(state, 'wss://auth.example/')).toBe('restricted');

    // AUTH が来ても EOSE/EVENT が通るリレーは connected（緑）に戻る
    expect(resolveRelayConnectionStatus(state, 'wss://optional-auth.example')).toBe('restricted');
    optionalAuthWs.emitMessage(['EOSE', 'sub-1']);
    expect(resolveRelayConnectionStatus(state, 'wss://optional-auth.example')).toBe('connected');

    // CLOSED(payment-required) を受けたら切断・プール削除後でも restricted を維持
    expect(resolveRelayConnectionStatus(state, 'wss://paid.example')).toBe('connected');
    closedWs.emitMessage(['CLOSED', 'sub-2', 'payment-required: pay invoice']);
    expect(resolveRelayConnectionStatus(state, 'wss://paid.example')).toBe('restricted');
    closedWs.readyState = 3;
    expect(resolveRelayConnectionStatus(state, 'wss://paid.example')).toBe('restricted');
    state.pool.relays.delete('wss://paid.example');
    expect(resolveRelayConnectionStatus(state, 'wss://paid.example')).toBe('restricted');

    // DOM のドットとツールチップにも反映される
    renderRelayList([{ url: 'wss://auth.example', read: true, write: true }], state);
    const dot = document.querySelector('#relayList .relay-item .relay-status-dot');
    expect(dot.classList.contains('relay-status-dot--restricted')).toBe(true);
    expect(dot.title).toContain('認証・制限あり');
  });
});
