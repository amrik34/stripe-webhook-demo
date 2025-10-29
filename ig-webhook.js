import express from "express";
import fetch from "node-fetch";
import dotenv from "dotenv";
dotenv.config();

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    demoMode: process.env.DEMO_MODE === "true",
    hasOpenAI: Boolean(process.env.OPENAI_API_KEY),
    hasPageToken: Boolean(process.env.PAGE_ACCESS_TOKEN),
    hasVerifyToken: Boolean(process.env.META_VERIFY_TOKEN),
  });
});

// Verification
app.get("/webhook", (req, res) => {
  if (
    req.query["hub.mode"] === "subscribe" &&
    req.query["hub.verify_token"] === process.env.META_VERIFY_TOKEN
  ) {
    console.log("✅ Verified Meta webhook");
    res.send(req.query["hub.challenge"]);
  } else {
    res.sendStatus(403);
  }
});

// Message handler
app.post("/webhook", async (req, res) => {
  const entry = req.body.entry?.[0];
  const message = entry?.messaging?.[0];
  const text = message?.message?.text;

  if (text) {
    console.log("📩 Incoming DM:", text);

    // Send to OpenAI (or mock in demo mode)
    let reply = "Sorry, I couldn’t reply.";
    if (process.env.DEMO_MODE === "true" || !process.env.OPENAI_API_KEY) {
      reply = `Echo: ${text}`;
    } else {
      const ai = await fetch("https://api.openai.com/v1/chat/completions", {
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
      const aiJson = await ai.json();
      reply = aiJson.choices?.[0]?.message?.content || reply;
    }

    // Send reply to Meta (or log in demo mode)
    if (process.env.DEMO_MODE === "true" || !process.env.PAGE_ACCESS_TOKEN) {
      console.log("🤖 Demo reply:", { to: message?.sender?.id, text: reply });
    } else {
      const resSend = await fetch(
        `https://graph.facebook.com/v17.0/me/messages?access_token=${process.env.PAGE_ACCESS_TOKEN}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipient: { id: message.sender.id },
            message: { text: reply },
          }),
        }
      );
      const json = await resSend.json();
      console.log("✅ Reply sent:", json);
    }
  }

  res.sendStatus(200);
});

app.listen(3001, () => console.log("🚀 IG webhook on port 3001"));
