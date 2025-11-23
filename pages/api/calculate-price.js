// pages/api/calculate-price.js
import { adminDb } from '../../lib/firebaseAdmin';

const mockPricingRules = [
  {
    id: 'mock-rule-1',
    name: 'Document A4 Full Colour',
    rule_type: 'per_copy',
    params: {
      paper_size: 'A4',
      color_mode: 'full_color',
      media_type: 'document',
      price: 5,
    },
    active: true,
  },
  {
    id: 'mock-rule-2',
    name: 'Photo 4R Full Colour',
    rule_type: 'per_copy',
    params: {
      paper_size: '4R',
      color_mode: 'full_color',
      media_type: 'photo',
      price: 12,
    },
    active: true,
  },
];

async function loadPricingRules() {
  try {
    const snapshot = await adminDb.collection('pricingRules').where('active', '==', true).get();
    if (snapshot.empty) {
      return mockPricingRules;
    }
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  } catch (err) {
    console.error('Failed to load pricing rules from Firestore', err);
    return mockPricingRules;
  }
}

function findPriceForItem(rules, item) {
  const match = rules.find((r) => {
    const p = r.params || {};
    return (
      r.rule_type === 'per_copy' &&
      (!p.paper_size || p.paper_size === item.paper_size) &&
      (!p.color_mode || p.color_mode === item.color_mode) &&
      (!p.media_type || p.media_type === item.media_type)
    );
  });

  return match?.params?.price ?? 0;
}

export default async function handler(req, res) {
  // Allow CORS from any origin for now (we can tighten later)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const { items, delivery } = req.body || {};

    if (!Array.isArray(items)) {
      res.status(400).json({ error: 'items must be an array' });
      return;
    }

    const pricingRules = await loadPricingRules();

    let total = 0;
    const breakdown = [];

    for (const item of items) {
      const perCopy = findPriceForItem(pricingRules, item);
      const itemTotal = perCopy * (item.copies || 1);
      total += itemTotal;
      breakdown.push({
        label: `${item.paper_size} ${item.color_mode} (${item.media_type}) × ${item.copies || 1}`,
        amount: itemTotal,
      });
    }

    const deliveryFee = delivery?.option === 'pickup' ? 0 : 60;
    if (deliveryFee > 0) {
      total += deliveryFee;
      breakdown.push({ label: 'Delivery', amount: deliveryFee });
    }

    res.status(200).json({ total, breakdown });
  } catch (err) {
    console.error('calculate-price error', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}