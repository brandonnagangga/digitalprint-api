// pages/api/pricing-rules.js
import { adminAuth, adminDb } from '../../lib/firebaseAdmin';

const ALLOWED_ORIGIN = 'https://digital-printing-system.web.app';

function applyCors(res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Content-Type', 'application/json');
}

async function requireAdmin(req, res) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header' });
      return null;
    }

    const idToken = authHeader.substring('Bearer '.length);
    const decoded = await adminAuth.verifyIdToken(idToken);

    const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
    const role = userDoc.exists ? userDoc.data().role : 'customer';

    if (role !== 'admin' && role !== 'superAdmin') {
      res.status(403).json({ error: 'Forbidden: admin access required' });
      return null;
    }

    return { uid: decoded.uid, role };
  } catch (err) {
    console.error('Auth error in /api/pricing-rules', err);
    res.status(401).json({ error: 'Invalid or expired token' });
    return null;
  }
}

export default async function handler(req, res) {
  applyCors(res);

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  try {
    if (req.method === 'GET') {
      const snapshot = await adminDb.collection('pricingRules').get();
      const rules = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      res.status(200).json(rules);
      return;
    }

    if (req.method === 'POST') {
      const { rule } = req.body || {};
      if (!rule || typeof rule !== 'object') {
        res.status(400).json({ error: 'Missing rule payload' });
        return;
      }

      const ref = await adminDb.collection('pricingRules').add({
        ...rule,
        active: rule.active !== false,
      });

      const doc = await ref.get();
      res.status(201).json({ id: ref.id, ...doc.data() });
      return;
    }

    if (req.method === 'PATCH') {
      const { ruleId, updates } = req.body || {};
      if (!ruleId || !updates || typeof updates !== 'object') {
        res.status(400).json({ error: 'Missing ruleId or updates' });
        return;
      }

      const ref = adminDb.collection('pricingRules').doc(ruleId);
      await ref.set(updates, { merge: true });
      const doc = await ref.get();
      if (!doc.exists) {
        res.status(404).json({ error: 'Rule not found after update' });
        return;
      }

      res.status(200).json({ id: doc.id, ...doc.data() });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Error in /api/pricing-rules handler', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}
