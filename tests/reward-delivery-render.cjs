// Render the actual React checkout, customer tracking and admin form without a browser.
const React = require('react');
globalThis.React = React;
const { renderToStaticMarkup } = require('react-dom/server');
const assert = require('node:assert/strict');
const {
  OrderCard,
  CheckoutDialog,
  AdminOrders,
} = require('../apps/web/app/reward-orders.tsx');
const reward = { id: 'cap', name: 'Cricket Cap', cost: 20, stock: 1, active: true };
const delivery = {
  recipientName: 'Test Fan',
  mobile: '+91 90000 00000',
  alternateMobile: '',
  addressLine1: '12 Example Street',
  addressLine2: '',
  landmark: '',
  city: 'Example City',
  state: 'Andhra Pradesh',
  postalCode: '534001',
  country: 'India',
};
const order = {
  id: 'test-order',
  reward,
  cost: 20,
  status: 'SHIPPED',
  createdAt: '2026-12-25T04:00:00.000Z',
  updatedAt: '2026-12-25T04:00:00.000Z',
  estimatedDeliveryDate: '2027-01-04T00:00:00.000Z',
  delivery,
  courier: 'Self delivery',
  trackingNumber: 'TEST-123',
  shipmentNote: 'In transit',
  deliveryInitiatedAt: '2026-12-25T04:00:00.000Z',
  shippedAt: '2026-12-25T04:00:00.000Z',
  outForDeliveryAt: null,
  deliveredAt: null,
  version: 2,
};
function contains(html, labels) {
  for (const label of labels) assert.ok(html.includes(label), 'Missing: ' + label);
}
const html = renderToStaticMarkup(React.createElement(OrderCard, { order }));
contains(html, [
  '4 Jan 2027',
  'Delivery initiated',
  'Shipped',
  'Out for delivery',
  'Delivered',
  'TEST-123',
  'Test Fan',
  'Points deducted',
  '20 pts',
]);
const checkout = renderToStaticMarkup(
  React.createElement(CheckoutDialog, {
    reward,
    recipientName: 'Test Fan',
    balance: 100,
    onCancel: () => {},
    onConfirm: async () => {},
  }),
);
contains(checkout, [
  'Recipient full name',
  'Mobile number',
  'PIN code',
  'Estimated delivery by',
  'Confirm redemption',
  'Points to deduct',
  '80 pts',
]);
const admin = renderToStaticMarkup(
  React.createElement(AdminOrders, {
    orders: [order],
    token: 'test',
    onSaved: () => {},
    onRefresh: () => {},
    loading: false,
  }),
);
contains(admin, [
  'Update shipment',
  'Order status',
  'Courier / delivery service',
  'Tracking number (optional)',
  'Delivery update (visible to customer)',
  'Save shipment update',
]);
const legacy = renderToStaticMarkup(
  React.createElement(OrderCard, {
    order: { ...order, status: 'FULFILLED', delivery: null, estimatedDeliveryDate: null },
  }),
);
contains(legacy, [
  'Fulfilled (legacy)',
  'Not recorded',
  'Delivery details were not recorded',
]);
console.log(
  'PASS React checkout, customer timeline, legacy orders and administrator shipment form markup.',
);
