import express from "express";
import bodyParser from "body-parser";
import fetch from "node-fetch";
import dotenv from "dotenv";

dotenv.config();
const app = express();
app.use(bodyParser.json());

// For Meta Webhook Verification (first setup step)
app.get("/webhook", (req, res) => {
  const VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || process.env.VERIFY_TOKEN;
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode && token && mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("✅ Webhook verified");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    demoMode: process.env.DEMO_MODE === "true",
    hasOpenAI: Boolean(process.env.OPENAI_API_KEY),
    hasPageToken: Boolean(process.env.PAGE_ACCESS_TOKEN),
    hasVerifyToken: Boolean(process.env.META_VERIFY_TOKEN || process.env.VERIFY_TOKEN),
  });
});

// For receiving messages
app.post("/webhook", async (req, res) => {
  const body = req.body;

  if (body.object === "page") {
    for (const entry of body.entry) {
      const event = entry.messaging && entry.messaging[0];
      if (event && event.message && event.message.text) {
        const senderId = event.sender.id;
        const userMessage = event.message.text;
        console.log("📩 Received DM:", userMessage);

        // Call OpenAI (or mock)
        const aiReply = await getAIReply(userMessage);

        // Send reply via Meta Send API
        await sendMessage(senderId, aiReply);
      }
    }
  }

  res.sendStatus(200);
});

async function getAIReply(text) {
  // Example mock or OpenAI call
  try {
    if (process.env.DEMO_MODE === "true" || !process.env.OPENAI_API_KEY) {
      return `Echo: ${text}`;
    }
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: text }],
      }),
    });
    const data = await response.json();
    return data.choices?.[0]?.message?.content || "Hello from AI 👋";
  } catch {
    return "Hello! This is a demo AI reply 🤖";
  }
}

async function sendMessage(recipientId, text) {
  if (process.env.DEMO_MODE === "true" || !process.env.PAGE_ACCESS_TOKEN) {
    console.log("🤖 Demo reply:", { to: recipientId, text });
    return;
  }
  const url = `https://graph.facebook.com/v17.0/me/messages?access_token=${process.env.PAGE_ACCESS_TOKEN}`;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
    }),
  });
  console.log("✅ Sent reply:", text);
}

app.listen(process.env.PORT || 3000, () =>
  console.log("🚀 Meta AI Auto-reply server running")
);
