const express = require("express");
const app = express();

app.use(express.json());

// ---------------- CONTEXT STORAGE ----------------
let categoryContext = {};
let merchantContext = {};
let customerContext = {};
let triggerContext = {};

// ---------------- HEALTH ----------------
app.get("/v1/healthz", (req, res) => {
res.json({
status: "ok",
uptime_seconds: process.uptime(),
contexts_loaded: {
category: Object.keys(categoryContext).length,
merchant: Object.keys(merchantContext).length,
customer: Object.keys(customerContext).length,
trigger: Object.keys(triggerContext).length
}
});
});

// ---------------- METADATA ----------------
app.get("/v1/metadata", (req, res) => {
res.json({
team_name: "Ashiya Bot",
team_members: ["Ashiya"],
model: "rule-based v1",
approach: "context storage + trigger-based response",
contact_email: "[your-email@example.com](mailto:your-email@example.com)",
version: "1.0"
});
});

// ---------------- CONTEXT ----------------
app.post("/v1/context", (req, res) => {
const { scope, context_id, payload } = req.body;

if (scope === "category") {
categoryContext[context_id] = payload;
} else if (scope === "merchant") {
merchantContext[context_id] = payload;
} else if (scope === "customer") {
customerContext[context_id] = payload;
} else if (scope === "trigger") {
triggerContext[context_id] = payload;
}

res.json({ accepted: true });
});

// ---------------- TICK ----------------
app.post("/v1/tick", (req, res) => {
const { available_triggers } = req.body;

let actions = [];

available_triggers.forEach((triggerId) => {
const trigger = triggerContext[triggerId];
if (!trigger) return;

const merchant = merchantContext[trigger.merchant_id];
const category = merchant ? categoryContext[merchant.category_slug] : null;

const owner = merchant?.identity?.owner_first_name || "there";
const merchantName = merchant?.identity?.name || "your business";

let handled = false;

// ---------- CASE 1: RESEARCH DIGEST ----------
if (trigger.kind === "research_digest") {
  handled = true;

  actions.push({
    conversation_id: `conv_${triggerId}`,
    merchant_id: trigger.merchant_id,
    customer_id: null,
    send_as: "vera",
    trigger_id: triggerId,
    body: `Hi ${owner}, quick insight for ${merchantName} — new research in your category shows improved outcomes with updated practices. This could help improve engagement with your regular customers. Want me to pull a short summary and draft a ready-to-send message for your patients?`,
    cta: "open_ended",
    suppression_key: `research_${triggerId}`,
    rationale: "Research trigger detected and shared with merchant"
  });
}

// ---------- CASE 2: CUSTOMER RECALL ----------
if (trigger.kind === "recall_due" && trigger.customer_id) {
  handled = true;

  const customer = customerContext[trigger.customer_id];
  const customerName = customer?.profile?.name || "Customer";

  actions.push({
    conversation_id: `conv_${triggerId}`,
    merchant_id: trigger.merchant_id,
    customer_id: trigger.customer_id,
    send_as: "merchant_on_behalf",
    trigger_id: triggerId,
    body: `Hi ${customerName}, it's been a while since your last visit at ${merchantName}. You're due for a follow-up. We have a few convenient slots available this week. Would you like me to book one for you?`,
    cta: "binary_yes_no",
    suppression_key: `recall_${triggerId}`,
    rationale: "Customer recall trigger for re-engagement"
  });
}

// ---------- CASE 3: FALLBACK ----------
if (!handled) {
  actions.push({
    conversation_id: `conv_${triggerId}`,
    merchant_id: trigger.merchant_id,
    customer_id: null,
    send_as: "vera",
    trigger_id: triggerId,
    body: `Hi ${owner}, I found something that could help improve engagement for ${merchantName}. Want me to share details?`,
    cta: "open_ended",
    suppression_key: `generic_${triggerId}`,
    rationale: "Fallback handling for unknown trigger"
  });
}

});

res.json({ actions });
});

// ---------------- REPLY ----------------
app.post("/v1/reply", (req, res) => {
const { message } = req.body;

const msg = (message || "").toLowerCase();

// Auto-reply detection
if (msg.includes("thank you for contacting")) {
return res.json({
action: "wait",
wait_seconds: 14400,
rationale: "Detected auto-reply, waiting for real response"
});
}

// Positive response
if (msg.includes("yes") || msg.includes("ok")) {
return res.json({
action: "send",
body: "Great! I’ll prepare everything for you. Do you also want me to send it directly to your customers?",
cta: "binary_yes_no",
rationale: "User showed positive intent"
});
}

// Negative response
if (msg.includes("stop") || msg.includes("not interested")) {
return res.json({
action: "end",
rationale: "User opted out"
});
}

// Default fallback
return res.json({
action: "send",
body: "Got it. Let me know how you'd like to proceed.",
cta: "open_ended",
rationale: "Fallback response"
});
});

// ---------------- START SERVER ----------------
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
console.log(`Server running on port ${PORT}`);
});
