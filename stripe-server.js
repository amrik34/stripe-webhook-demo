import express from "express";
import bodyParser from "body-parser";
import Stripe from "stripe";
import admin from "firebase-admin";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const stripe = new Stripe(process.env.STRIPE_SECRET || "");

let db = null;
try {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    console.warn("⚠️ FIREBASE_SERVICE_ACCOUNT_JSON missing; Firestore writes disabled");
  } else {
    admin.initializeApp({
      credential: admin.credential.cert(
        JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
      ),
    });
    db = admin.firestore();
  }
} catch (e) {
  console.error("❌ Firebase init failed:", e.message);
}

app.get("/health", (_req, res) => {
  const healthy = Boolean(process.env.STRIPE_SECRET && process.env.STRIPE_ENDPOINT_SECRET);
  res.status(healthy ? 200 : 500).json({
    ok: healthy,
    stripeSecret: Boolean(process.env.STRIPE_SECRET),
    endpointSecret: Boolean(process.env.STRIPE_ENDPOINT_SECRET),
    firestoreReady: Boolean(db),
    demoMode: process.env.DEMO_MODE === "true",
  });
});

app.post(
  "/webhook",
  bodyParser.raw({ type: "application/json" }),
  async (req, res) => {
    const sig = req.headers["stripe-signature"];
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_ENDPOINT_SECRET
      );
    } catch (err) {
      console.error("❌ Signature error", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === "invoice.payment_succeeded") {
      const invoice = event.data.object;
      const doc = {
        invoice_id: `invoice_${invoice.id.slice(-6)}`,
        amount_paid: invoice.amount_paid,
        created_at: new Date(invoice.created * 1000).toISOString(),
      };
      if (db) {
        await db.collection("stripe_events").add(doc);
        console.log("✅ Firestore write:", doc);
      } else {
        console.log("ℹ️ Firestore disabled; would write:", doc);
      }
    }

    res.sendStatus(200);
  }
);

// Demo-only: simulate an invoice.payment_succeeded write without Stripe CLI/ngrok
app.post("/simulate/stripe-success", express.json(), async (req, res) => {
  if (process.env.DEMO_MODE !== "true") {
    return res.status(403).json({ ok: false, error: "Forbidden: DEMO_MODE required" });
  }

  const now = Math.floor(Date.now() / 1000);
  const amountPaid = typeof req.body?.amount_paid === "number" ? req.body.amount_paid : 1200;
  const invoiceId = typeof req.body?.invoice_id === "string" ? req.body.invoice_id : `in_${Math.random().toString(36).slice(2, 8)}`;

  const doc = {
    invoice_id: `invoice_${invoiceId.slice(-6)}`,
    amount_paid: amountPaid,
    created_at: new Date(now * 1000).toISOString(),
    _simulated: true,
  };

  try {
    if (db) {
      await db.collection("stripe_events").add(doc);
      console.log("✅ Firestore write (simulated):", doc);
    } else {
      console.log("ℹ️ Firestore disabled; would write (simulated):", doc);
    }
    res.json({ ok: true, doc, wroteToFirestore: Boolean(db) });
  } catch (e) {
    console.error("❌ Simulate write failed:", e.message);
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.listen(3000, () => console.log("🚀 Stripe webhook running on port 3000"));


