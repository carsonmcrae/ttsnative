// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Offer store-backed plans and a free on-device reading mode.
 * Scope: Store pricing, explicit restoration and local speech controls.
 * Does NOT belong: Unlocking features based on a button tap or a stored preference.
 */

import type { useDevice } from './useDevice';
type Device = ReturnType<typeof useDevice>;
export function Controls({ device: d }: { device: Device }) {
  return (
    <div className="controls">
      <label>
        Device voice
        <select
          value={d.voice}
          onChange={(e) => {
            d.stop();
            d.setVoice(e.target.value);
          }}
        >
          <option value="">Automatic</option>
          {d.voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Speed
        <select
          value={d.rate}
          onChange={(e) => {
            d.stop();
            d.setRate(Number(e.target.value));
          }}
        >
          {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
const purchaseHelp = {
  PENDING: 'Payment is pending. Pro will activate when Google Play confirms your purchase.',
  BILLING:
    'Could not confirm your subscription. Check Google Play and restore purchases before trying to buy again.',
  PRICE: 'Check the current price and plan before trying again.',
  VERIFY:
    'Could not verify the Google Play receipt. Restore purchases with the account that bought Pro.',
  ACK: 'Payment needs confirmation. Reconnect and restore purchases to finish, or Google Play may refund you.',
  SUSPENDED:
    'Google Play suspended the subscription. Check payment details in Google Play, then restore purchases.',
};
export function Plans({ device: d }: { device: Device }) {
  return (
    <section>
      <h1>{d.store.active ? 'Pro is active' : 'Listen with Light'}</h1>
      <p>
        Paste text or open a text file, choose a voice and adjust the speed. Your phone reads aloud
        without a computer.
      </p>
      <h2>Pro library</h2>
      {d.store.issue && <p role="alert">{purchaseHelp[d.store.issue]}</p>}
      <p>
        Save books on this device, resume where you left off, bookmark passages, search and set a
        sleep timer. Your existing books stay readable and exportable if you stop subscribing.
      </p>
      {d.store.active && d.store.supportsPurchases === false ? (
        <p>This test installation previews Pro. There is no charge or subscription.</p>
      ) : d.store.active ? (
        <button
          disabled={!!d.busy}
          onClick={() => d.request({ action: 'manage' }, 'Opening subscriptions…')}
        >
          Manage subscription
        </button>
      ) : (
        <>
          {(['monthly', 'annual'] as const).map(
            (plan) =>
              d.store.prices[plan] && (
                <button
                  key={plan}
                  className="primary"
                  disabled={!!d.busy}
                  onClick={() => d.request({ action: 'purchase', plan }, 'Waiting for the store…')}
                >
                  {plan === 'monthly' ? 'Monthly' : 'Annual'} · {d.store.prices[plan]} per{' '}
                  {plan === 'monthly' ? 'month' : 'year'}
                </button>
              ),
          )}
          {Object.keys(d.store.prices).length ? (
            <p>
              Renews automatically until canceled. Manage or cancel in your store account. A
              subscription applies to the store where you bought it.
            </p>
          ) : (
            <p>Plans are unavailable in this build or store. Light is ready to use.</p>
          )}
        </>
      )}
      {d.store.supportsPurchases !== false && (
        <button
          disabled={!!d.busy}
          onClick={() => d.request({ action: 'restore' }, 'Restoring purchases…')}
        >
          Restore purchases
        </button>
      )}
      <h2>Privacy and storage</h2>
      <p>
        Use a trusted device speech engine. The app requests local voices and sends no text to
        TTSNative. Store purchases need a connection. Reader copies include your text and bookmarks.
        Keep a copy outside the app before uninstalling.
      </p>
    </section>
  );
}
