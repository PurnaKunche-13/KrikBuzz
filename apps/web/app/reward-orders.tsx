'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request, rewardImageSrc } from './http';

export type DeliveryAddress = {
  recipientName: string;
  mobile: string;
  alternateMobile: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};
export type OrderReward = {
  id: string;
  name: string;
  imageUrl?: string;
  category?: string;
  description?: string;
  cost: number;
  stock: number;
  active: boolean;
};
export type RewardOrder = {
  id: string;
  reward: OrderReward;
  cost: number;
  status: string;
  createdAt: string;
  updatedAt: string | null;
  delivery: DeliveryAddress | null;
  estimatedDeliveryDate: string | null;
  courier: string | null;
  trackingNumber: string | null;
  shipmentNote: string | null;
  deliveryInitiatedAt: string | null;
  shippedAt: string | null;
  outForDeliveryAt: string | null;
  deliveredAt: string | null;
  version: number;
  user?: { name: string; email?: string };
};

const stages = [
  ['ORDER_PLACED', 'Order placed'],
  ['DELIVERY_INITIATED', 'Delivery initiated'],
  ['SHIPPED', 'Shipped'],
  ['OUT_FOR_DELIVERY', 'Out for delivery'],
  ['DELIVERED', 'Delivered'],
] as const;
export const orderStatusOptions = stages.map(([value, label]) => ({ value, label }));

function currentStatus(order: RewardOrder) {
  return order.status === 'PENDING' ? 'ORDER_PLACED' : order.status;
}
export function orderStatusLabel(status: string) {
  if (status === 'FULFILLED') return 'Fulfilled (legacy)';
  return (
    stages.find(([id]) => id === (status === 'PENDING' ? 'ORDER_PLACED' : status))?.[1] ??
    status
  );
}
export function orderIsOpen(order: RewardOrder) {
  return !['DELIVERED', 'FULFILLED'].includes(order.status);
}

const dateFormat = (value: string | null | undefined, calendarDate = false) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Not recorded';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: calendarDate ? 'UTC' : 'Asia/Kolkata',
  }).format(date);
};
function previewDeliveryDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(now);
  const n = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(n('year'), n('month') - 1, n('day') + 10)).toISOString();
}
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

function RewardPhoto({ reward }: { reward: OrderReward }) {
  const [failed, setFailed] = useState(false);
  const src = rewardImageSrc(reward.imageUrl);
  useEffect(() => setFailed(false), [src]);
  return (
    <div className="order-photo">
      {src && !failed ? (
        <img src={src} alt={reward.name} onError={() => setFailed(true)} />
      ) : (
        <span aria-hidden="true">◇</span>
      )}
    </div>
  );
}

export function CheckoutDialog({
  reward,
  recipientName,
  balance,
  onCancel,
  onConfirm,
}: {
  reward: OrderReward;
  recipientName: string;
  balance: number | null;
  onCancel: () => void;
  onConfirm: (delivery: DeliveryAddress) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [country, setCountry] = useState('India');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const fields = new FormData(event.currentTarget);
    const get = (key: keyof DeliveryAddress) => String(fields.get(key) || '').trim();
    const delivery: DeliveryAddress = {
      recipientName: get('recipientName'),
      mobile: get('mobile'),
      alternateMobile: get('alternateMobile'),
      addressLine1: get('addressLine1'),
      addressLine2: get('addressLine2'),
      landmark: get('landmark'),
      city: get('city'),
      state: get('state'),
      postalCode: get('postalCode'),
      country: get('country'),
    };
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await onConfirm(delivery);
    } catch (e) {
      setError(errorText(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="checkout-dialog panel"
      aria-labelledby="checkout-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting.current) onCancel();
      }}
    >
      <div className="checkout-heading">
        <div>
          <h2 id="checkout-title">Delivery details</h2>
          <p className="muted">Confirm your address to redeem this product.</p>
        </div>
        <button
          type="button"
          className="secondary"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close checkout"
        >
          ×
        </button>
      </div>
      <div className="checkout-product">
        <RewardPhoto reward={reward} />
        <div>
          <strong>{reward.name}</strong>
          <p className="accent">{reward.cost.toLocaleString()} practice pts</p>
          <small className="muted">
            Estimated delivery by {dateFormat(previewDeliveryDate(), true)}
          </small>
        </div>
      </div>
      <form className="delivery-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="delivery-grid">
            <label className="delivery-full">
              Recipient full name
              <input
                name="recipientName"
                autoComplete="shipping name"
                defaultValue={recipientName}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label>
              Mobile number
              <input
                name="mobile"
                type="tel"
                inputMode="tel"
                autoComplete="shipping tel"
                placeholder="+91 98765 43210"
                required
                minLength={7}
                maxLength={30}
              />
            </label>
            <label>
              Alternate number (optional)
              <input name="alternateMobile" type="tel" inputMode="tel" maxLength={30} />
            </label>
            <label className="delivery-full">
              House / flat number, building and street
              <input
                name="addressLine1"
                autoComplete="shipping address-line1"
                required
                minLength={5}
                maxLength={200}
              />
            </label>
            <label className="delivery-full">
              Area / address line 2 (optional)
              <input
                name="addressLine2"
                autoComplete="shipping address-line2"
                maxLength={150}
              />
            </label>
            <label className="delivery-full">
              Landmark (optional)
              <input name="landmark" maxLength={100} />
            </label>
            <label>
              City / town
              <input
                name="city"
                autoComplete="shipping address-level2"
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label>
              State / region
              <input
                name="state"
                autoComplete="shipping address-level1"
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label>
              {/^india$/i.test(country.trim()) ? 'PIN code' : 'Postal code'}
              <input
                name="postalCode"
                autoComplete="shipping postal-code"
                inputMode={/^india$/i.test(country.trim()) ? 'numeric' : 'text'}
                pattern={/^india$/i.test(country.trim()) ? '[1-9][0-9]{5}' : undefined}
                required
                minLength={3}
                maxLength={15}
              />
            </label>
            <label>
              Country
              <input
                name="country"
                autoComplete="shipping country-name"
                required
                minLength={2}
                maxLength={80}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              />
            </label>
          </div>
        </fieldset>
        <div className="checkout-summary">
          <div>
            <span>Points to deduct</span>
            <b>{reward.cost.toLocaleString()} pts</b>
          </div>
          <div>
            <span>Estimated remaining balance</span>
            <b className="accent">
              {balance === null
                ? '—'
                : Math.max(0, balance - reward.cost).toLocaleString() + ' pts'}
            </b>
          </div>
          <p className="muted">
            Delivery is estimated within 10 calendar days. Your address and phone are used
            for order fulfillment; no cash payment is required.
          </p>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary wide" type="submit" disabled={busy}>
          {busy
            ? 'Confirming order…'
            : 'Confirm redemption · ' + reward.cost.toLocaleString() + ' pts'}
        </button>
      </form>
    </dialog>
  );
}

export function OrderCard({
  order,
  admin = false,
}: {
  order: RewardOrder;
  admin?: boolean;
}) {
  const status = currentStatus(order);
  const stage = stages.findIndex(([id]) => id === status);
  const timestamps = [
    order.createdAt,
    order.deliveryInitiatedAt,
    order.shippedAt,
    order.outForDeliveryAt,
    order.deliveredAt,
  ];
  const address = order.delivery;
  const delivered = status === 'DELIVERED';
  return (
    <article className="panel inner order-card">
      <div className="order-header">
        <div className="order-product">
          <RewardPhoto reward={order.reward} />
          <div>
            <h3>{order.reward.name}</h3>
            <p className="muted">Ordered {dateFormat(order.createdAt)}</p>
            {admin && order.user && (
              <small className="muted">
                {order.user.name} · {order.user.email}
              </small>
            )}
          </div>
        </div>
        <span
          className={
            'order-status ' + (delivered ? 'delivered' : stage >= 2 ? 'in-transit' : '')
          }
        >
          {orderStatusLabel(status)}
        </span>
      </div>
      <div className="order-facts">
        <div className="order-estimate">
          <small>{delivered ? 'Marked delivered on' : 'Estimated delivery by'}</small>
          <strong>
            {delivered
              ? dateFormat(order.deliveredAt)
              : order.estimatedDeliveryDate
                ? dateFormat(order.estimatedDeliveryDate, true)
                : 'Not recorded'}
          </strong>
          {delivered && order.estimatedDeliveryDate && (
            <small>
              Original estimate: {dateFormat(order.estimatedDeliveryDate, true)}
            </small>
          )}
        </div>
        <div>
          <small>Points deducted</small>
          <strong>{order.cost.toLocaleString()} pts</strong>
        </div>
      </div>
      {stage >= 0 ? (
        <ol className="order-timeline" aria-label="Delivery progress">
          {stages.map(([id, label], index) => (
            <li
              key={id}
              className={
                (stage >= index ? 'complete ' : '') + (stage === index ? 'current' : '')
              }
              aria-current={stage === index ? 'step' : undefined}
            >
              <span className="timeline-dot" aria-hidden="true">
                {stage > index || (delivered && stage === index)
                  ? '✓'
                  : stage === index
                    ? '●'
                    : '○'}
              </span>
              <div>
                <b>{label}</b>
                <small>
                  {timestamps[index]
                    ? dateFormat(timestamps[index])
                    : stage >= index
                      ? 'Date not recorded'
                      : 'Pending'}
                </small>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">
          Historical order: the previous fulfillment status did not record shipment or
          delivery dates.
        </p>
      )}
      {(order.courier || order.trackingNumber || order.shipmentNote) && (
        <div className="order-shipment">
          {order.courier && (
            <div>
              <small>Courier</small>
              <b>{order.courier}</b>
            </div>
          )}
          {order.trackingNumber && (
            <div>
              <small>Tracking number</small>
              <b className="tracking-number">{order.trackingNumber}</b>
            </div>
          )}
          {order.shipmentNote && <p className="delivery-note">{order.shipmentNote}</p>}
        </div>
      )}
      <details className="order-address" open={admin || undefined}>
        <summary>Delivery address</summary>
        {address ? (
          <div className="delivery-address-text">
            <strong>{address.recipientName}</strong>
            <p>
              {[
                address.addressLine1,
                address.addressLine2,
                address.landmark,
                address.city,
                address.state,
                address.postalCode,
                address.country,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
            <p>
              Mobile: {address.mobile}
              {address.alternateMobile && ' · Alternate: ' + address.alternateMobile}
            </p>
          </div>
        ) : (
          <p className="muted">
            Delivery details were not recorded for this older order.
          </p>
        )}
      </details>
      <div className="order-footer">
        <small className="muted">
          Order ID: <span>{order.id}</span>
        </small>
        {order.updatedAt && (
          <small className="muted">Updated {dateFormat(order.updatedAt)}</small>
        )}
      </div>
    </article>
  );
}

function ShipmentEditor({
  order,
  token,
  onSaved,
}: {
  order: RewardOrder;
  token: string;
  onSaved: (updated: RewardOrder) => void;
}) {
  const stage = stages.findIndex(([id]) => id === currentStatus(order));
  const legacy = order.status === 'FULFILLED';
  const options = legacy
    ? stages.slice(-1)
    : stages.slice(Math.max(0, stage), Math.min(stages.length, stage + 2));
  const [status, setStatus] = useState<string>(
    legacy ? 'DELIVERED' : currentStatus(order),
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const savingRef = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    if (
      status === 'DELIVERED' &&
      order.status !== 'DELIVERED' &&
      !window.confirm('Confirm this order has actually been delivered?')
    )
      return;
    const fields = new FormData(event.currentTarget);
    savingRef.current = true;
    setSaving(true);
    setMessage('');
    try {
      const updated = await request<RewardOrder>(
        '/admin/orders/' + encodeURIComponent(order.id),
        token,
        'PUT',
        {
          version: order.version,
          status,
          courier: String(fields.get('courier') || ''),
          trackingNumber: String(fields.get('trackingNumber') || ''),
          shipmentNote: String(fields.get('shipmentNote') || ''),
        },
      );
      onSaved(updated);
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  return (
    <form className="panel inner shipment-editor" onSubmit={submit}>
      <h3>Update shipment</h3>
      {!order.delivery && (
        <p className="muted">
          No delivery address was saved for this older order. Verify the recipient details
          before shipping.
        </p>
      )}
      {legacy && (
        <p className="muted">
          Only mark delivered after confirming receipt. The original fulfillment record
          has no delivery date.
        </p>
      )}
      <fieldset disabled={saving}>
        <div className="delivery-grid">
          <label className="delivery-full">
            Order status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {options.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Courier / delivery service
            <input
              name="courier"
              defaultValue={order.courier || ''}
              placeholder="Courier or self delivery"
              maxLength={100}
              required={!legacy && stages.findIndex(([id]) => id === status) >= 2}
            />
          </label>
          <label>
            Tracking number (optional)
            <input
              name="trackingNumber"
              defaultValue={order.trackingNumber || ''}
              maxLength={100}
            />
          </label>
          <label className="delivery-full">
            Delivery update (visible to customer)
            <textarea
              name="shipmentNote"
              defaultValue={order.shipmentNote || ''}
              placeholder="e.g. Parcel handed over to courier"
              maxLength={300}
              rows={3}
            />
          </label>
        </div>
      </fieldset>
      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
      <button className="primary" disabled={saving} type="submit">
        {saving ? 'Saving…' : 'Save shipment update'}
      </button>
    </form>
  );
}

export function AdminOrders({
  orders,
  token,
  onSaved,
  onRefresh,
  loading,
}: {
  orders: RewardOrder[];
  token: string;
  onSaved: (order: RewardOrder) => void;
  onRefresh: () => void;
  loading: boolean;
}) {
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const filtered = orders.filter(
    (order) =>
      (filter === 'ALL' || filter === currentStatus(order)) &&
      [
        order.id,
        order.reward.name,
        order.user?.name,
        order.delivery?.recipientName,
        order.trackingNumber,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="order-section">
      <section className="panel inner">
        <div className="section-head">
          <h2>Redemption orders</h2>
          <button className="secondary" disabled={loading} onClick={onRefresh}>
            {loading ? 'Refreshing…' : 'Refresh orders'}
          </button>
        </div>
        <p className="muted">
          Showing the latest 100 orders. Edit shipment details and move orders through
          each delivery stage. Points were deducted at confirmation.
        </p>
        <div className="delivery-grid">
          <label>
            Search orders
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Product, recipient, order ID or tracking"
            />
          </label>
          <label>
            Status
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="ALL">All statuses</option>
              {orderStatusOptions.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
              <option value="FULFILLED">Fulfilled (legacy)</option>
            </select>
          </label>
        </div>
      </section>
      {!filtered.length && (
        <section className="panel inner muted">
          {orders.length ? 'No orders match these filters.' : 'No orders received.'}
        </section>
      )}
      {filtered.map((order) => (
        <div key={order.id} className="admin-order-layout">
          <OrderCard order={order} admin />
          <ShipmentEditor
            key={order.id + ':' + order.version}
            order={order}
            token={token}
            onSaved={onSaved}
          />
        </div>
      ))}
    </div>
  );
}
