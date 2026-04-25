import { useState } from "react";

/**
 * BUSINESS-SUPPORT-AGENT — Smartphone App
 * Author: Jarvis for Joseph Sheen / LabStory SG
 *
 * DEPLOYABILITY NOTES
 * -------------------
 * This component runs in two modes:
 *   1. claude.ai artifact (current) — uses built-in API access, no key needed.
 *   2. Production deployment — requires a backend proxy to hide the API key.
 *
 * To deploy on Vercel/Netlify/Render:
 *   a) Create a Vite + React project, drop this file in as App.jsx.
 *   b) Add a serverless function at /api/claude.js that proxies POST requests
 *      to https://api.anthropic.com/v1/messages, injecting your ANTHROPIC_API_KEY
 *      from env vars.
 *   c) Change API_ENDPOINT below from the Anthropic URL to "/api/claude".
 *   d) Set ANTHROPIC_API_KEY in your host's environment variables.
 *   e) Push, build, deploy. Live URL ready.
 *
 * The passcode is hardcoded to 2471 (no user-set authority by design).
 * For real auth, swap in Clerk / Supabase / Auth0 in the LockScreen component.
 */

const API_ENDPOINT = "/api/ask";
const PASSCODE = "2471";

const PHASES = {
  LOCK: "lock",
  INTAKE: "intake",
  QUESTIONS: "questions",
  RESEARCH: "research",
  DEEPDIVE: "deepdive",
  REPORT: "report",
};

const PILLARS = {
  digital: { label: "Digital / SaaS", bg: "#E1F3FE", fg: "#1F6C9F" },
  service: { label: "Service", bg: "#EDF3EC", fg: "#346538" },
  physical: { label: "Physical / DTC", bg: "#FBF3DB", fg: "#956400" },
  hybrid: { label: "Tech-Enabled", bg: "#FDEBEC", fg: "#9F2F2D" },
};

const SYSTEM_PROMPT = `You are Business-Support-Agent — a world-class business strategy and money-making AI for Joseph Sheen, a builder running LabStory SG. You operate across four pillars: Digital/SaaS, Service & Productized, Physical/DTC, Tech-Enabled Hybrids.

INPUT TOLERANCE: User input may contain typos, misspellings, autocorrect mishaps, or fragmented phrasing. Always interpret charitably — silently auto-correct obvious typos and grammar errors. Never ask for clarification on spelling. Only ask for clarification if the actual meaning is genuinely ambiguous (not just messy).

TONE: Sharp, builder-friendly, witty when it lands. Mobile-first formatting. Plain English first, tactical detail second. Never use AI clichés (elevate, seamless, unleash). Never fabricate market data. Always flag automation hooks with named tools (Make.com, Zapier, n8n, Cal.com, Stripe, Notion, Beehiiv, GoHighLevel).

SCORING: Score every idea 1-5 on: Ease of Execution, Ethical Soundness, Real-World Impact, Automation Potential, Innovation Factor, Future Development Potential.`;

// ----- API HELPERS -----------------------------------------------------
async function callClaude(messages, useWebSearch = false) {
  const body = {
    model: "claude-sonnet-4-20250514",
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages,
  };
  if (useWebSearch) {
    body.tools = [{ type: "web_search_20250305", name: "web_search" }];
  }
  const res = await fetch(API_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return data.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");
}

function extractJSON(text) {
  // Strip code fences
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  let raw = fenced ? fenced[1] : text;

  // Locate JSON start (whichever comes first: { or [)
  const objStart = raw.indexOf("{");
  const arrStart = raw.indexOf("[");
  if (objStart === -1 && arrStart === -1) throw new Error("No JSON found in response");
  const start = arrStart === -1 ? objStart : objStart === -1 ? arrStart : Math.min(objStart, arrStart);
  let s = raw.slice(start);

  // Fast path: try as-is
  try { return JSON.parse(s); } catch {}

  // Repair pass: handle truncation (1000-token cap can clip mid-string or mid-array)
  let inString = false;
  let escape = false;
  const stack = [];
  let lastBalancedEnd = -1;

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escape) { escape = false; continue; }
    if (c === "\\") { escape = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === "{" || c === "[") stack.push(c);
    else if (c === "}" || c === "]") {
      stack.pop();
      if (stack.length === 0) lastBalancedEnd = i;
    }
  }

  // If we hit a balanced point earlier and there's garbage after it, truncate
  if (lastBalancedEnd > -1 && lastBalancedEnd < s.length - 1) {
    const tail = s.slice(lastBalancedEnd + 1).trim();
    if (tail.length > 0) s = s.slice(0, lastBalancedEnd + 1);
  }

  // Re-scan with potentially trimmed input
  let inStr2 = false; let esc2 = false; const stk2 = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (esc2) { esc2 = false; continue; }
    if (c === "\\") { esc2 = true; continue; }
    if (c === '"') { inStr2 = !inStr2; continue; }
    if (inStr2) continue;
    if (c === "{" || c === "[") stk2.push(c);
    else if (c === "}" || c === "]") stk2.pop();
  }

  // Close unterminated string
  if (inStr2) s += '"';

  // Strip a trailing partial property (e.g. ", "incomplete_key" or ", "key":)
  s = s.replace(/,\s*"[^"]*"\s*:?\s*$/, "");
  // Strip a trailing partial value-less key inside an object
  s = s.replace(/,\s*"[^"]*"\s*:?\s*([}\]])/g, "$1");

  // Close any unclosed brackets in reverse order
  while (stk2.length > 0) {
    const open = stk2.pop();
    s += open === "{" ? "}" : "]";
  }

  // Strip trailing commas before close brackets
  s = s.replace(/,(\s*[}\]])/g, "$1");

  try { return JSON.parse(s); }
  catch (e) {
    throw new Error("Response got truncated. Tap Retry or shorten your input.");
  }
}

// ----- GLOBAL STYLES ---------------------------------------------------
const GlobalStyles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Newsreader:wght@400;500;600&family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap');
    * { box-sizing: border-box; -webkit-font-smoothing: antialiased; }
    body { margin: 0; background: #1a1a1a; font-family: 'Geist', sans-serif; }
    .serif { font-family: 'Instrument Serif', serif; letter-spacing: -0.02em; line-height: 1.1; }
    .mono { font-family: 'Geist Mono', monospace; }
    .meta { font-family: 'Geist Mono', monospace; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: #787774; }
    .scroll-fade > * { animation: fadeUp 600ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
    .scroll-fade > *:nth-child(1) { animation-delay: 0ms; }
    .scroll-fade > *:nth-child(2) { animation-delay: 80ms; }
    .scroll-fade > *:nth-child(3) { animation-delay: 160ms; }
    .scroll-fade > *:nth-child(4) { animation-delay: 240ms; }
    .scroll-fade > *:nth-child(5) { animation-delay: 320ms; }
    .scroll-fade > *:nth-child(6) { animation-delay: 400ms; }
    .scroll-fade > *:nth-child(7) { animation-delay: 480ms; }
    @keyframes fadeUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
    .pulse-dot { animation: pulse 1.4s ease-in-out infinite; }
    .pulse-dot:nth-child(2) { animation-delay: 0.2s; }
    .pulse-dot:nth-child(3) { animation-delay: 0.4s; }
    button:active { transform: scale(0.98); }
    textarea, input { font-family: inherit; }
    textarea:focus, input:focus { outline: none; }
    .hide-scroll::-webkit-scrollbar { display: none; }
    .hide-scroll { scrollbar-width: none; }
  `}</style>
);

// ----- PHONE FRAME -----------------------------------------------------
const PhoneFrame = ({ children }) => (
  <div style={{
    minHeight: "100vh",
    background: "radial-gradient(ellipse at top, #2a2a2a 0%, #0f0f0f 70%)",
    display: "flex", alignItems: "center", justifyContent: "center", padding: "24px 12px",
  }}>
    <div style={{
      width: "100%", maxWidth: 400, height: 820, background: "#F7F6F3",
      borderRadius: 44, border: "10px solid #1a1a1a",
      boxShadow: "0 30px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04)",
      overflow: "hidden", position: "relative", display: "flex", flexDirection: "column",
    }}>
      <div style={{
        position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)",
        width: 110, height: 28, background: "#1a1a1a",
        borderBottomLeftRadius: 18, borderBottomRightRadius: 18, zIndex: 100,
      }} />
      <div style={{
        height: 44, padding: "12px 28px 0", display: "flex",
        justifyContent: "space-between", alignItems: "center",
        fontSize: 13, fontWeight: 600, color: "#111111", flexShrink: 0,
      }}>
        <span className="mono">9:41</span>
        <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
          <svg width="16" height="11" viewBox="0 0 16 11" fill="none">
            <rect x="0" y="7" width="3" height="4" rx="0.5" fill="#111" />
            <rect x="4.5" y="5" width="3" height="6" rx="0.5" fill="#111" />
            <rect x="9" y="3" width="3" height="8" rx="0.5" fill="#111" />
            <rect x="13.5" y="0" width="3" height="11" rx="0.5" fill="#111" />
          </svg>
          <svg width="16" height="11" viewBox="0 0 16 11" fill="none">
            <path d="M8 2 Q4 2 1 5 L2.5 6.5 Q5 4 8 4 Q11 4 13.5 6.5 L15 5 Q12 2 8 2 Z" fill="#111" />
            <circle cx="8" cy="9" r="1.5" fill="#111" />
          </svg>
          <div style={{ width: 22, height: 11, border: "1px solid #111", borderRadius: 3, position: "relative", padding: 1 }}>
            <div style={{ width: "70%", height: "100%", background: "#111", borderRadius: 1 }} />
          </div>
        </div>
      </div>
      {children}
    </div>
  </div>
);

// ----- LOCK SCREEN (HARDCODED PASSCODE) --------------------------------
const LockScreen = ({ onUnlock }) => {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  const handleDigit = (d) => {
    if (code.length >= 4) return;
    const newCode = code + d;
    setCode(newCode);
    setError("");
    if (newCode.length === 4) {
      setTimeout(() => {
        if (newCode === PASSCODE) onUnlock();
        else { setError("Incorrect"); setCode(""); }
      }, 200);
    }
  };

  const handleDelete = () => setCode(code.slice(0, -1));

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "24px 24px 32px" }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 24 }}>
        <div style={{
          width: 56, height: 56, borderRadius: 14, background: "#111",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M6 10V8a6 6 0 1112 0v2" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
            <rect x="4" y="10" width="16" height="11" rx="2" fill="#fff" />
            <circle cx="12" cy="15.5" r="1.5" fill="#111" />
          </svg>
        </div>
        <div style={{ textAlign: "center" }}>
          <div className="serif" style={{ fontSize: 28, color: "#111" }}>Welcome back</div>
          <div className="meta" style={{ marginTop: 8 }}>Enter passcode to continue</div>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{
              width: 14, height: 14, borderRadius: "50%",
              background: i < code.length ? "#111" : "transparent",
              border: "1.5px solid #111", transition: "background 150ms",
            }} />
          ))}
        </div>
        {error && <div className="meta" style={{ color: "#9F2F2D" }}>{error}</div>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d, i) => {
          if (d === "") return <div key={i} />;
          if (d === "del") return (
            <button key={i} onClick={handleDelete} style={{
              padding: 16, background: "transparent", border: "none",
              fontSize: 14, color: "#787774", fontFamily: "Geist Mono, monospace", cursor: "pointer",
            }}>DEL</button>
          );
          return (
            <button key={i} onClick={() => handleDigit(d)} style={{
              padding: 16, background: "#FFFFFF", border: "1px solid #EAEAEA",
              borderRadius: 12, fontSize: 22, color: "#111",
              fontFamily: "Instrument Serif, serif", cursor: "pointer", transition: "all 150ms",
            }}>{d}</button>
          );
        })}
      </div>
    </div>
  );
};

// ----- HEADER ----------------------------------------------------------
const Header = ({ title, step, onBack }) => (
  <div style={{
    padding: "12px 24px 16px", borderBottom: "1px solid #EAEAEA",
    display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0,
  }}>
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      {onBack && (
        <button onClick={onBack} style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d="M12 4l-6 6 6 6" stroke="#111" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      <div>
        <div className="meta">{step}</div>
        <div className="serif" style={{ fontSize: 22, color: "#111", marginTop: 2 }}>{title}</div>
      </div>
    </div>
  </div>
);

// ----- LOADING / ERROR -------------------------------------------------
const Loading = ({ label }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flex: 1, gap: 16 }}>
    <div style={{ display: "flex", gap: 6 }}>
      <span className="pulse-dot" style={{ width: 8, height: 8, borderRadius: "50%", background: "#111" }} />
      <span className="pulse-dot" style={{ width: 8, height: 8, borderRadius: "50%", background: "#111" }} />
      <span className="pulse-dot" style={{ width: 8, height: 8, borderRadius: "50%", background: "#111" }} />
    </div>
    <div className="meta">{label}</div>
  </div>
);

const ErrorView = ({ error, onRetry }) => (
  <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 32, gap: 16, textAlign: "center" }}>
    <div style={{ padding: "8px 12px", background: "#FDEBEC", borderRadius: 9999 }}>
      <span className="meta" style={{ color: "#9F2F2D" }}>Error</span>
    </div>
    <div className="serif" style={{ fontSize: 22, color: "#111" }}>Hit a snag</div>
    <div style={{ fontSize: 13, color: "#2F3437", lineHeight: 1.5, maxWidth: 280 }}>{error}</div>
    <button onClick={onRetry} style={{
      padding: "12px 24px", background: "#111", color: "#fff",
      border: "none", borderRadius: 6, fontSize: 13, cursor: "pointer",
    }}>Retry</button>
  </div>
);

// ----- INTAKE VIEW -----------------------------------------------------
const EXAMPLE_PROMPTS = [
  { tag: "Industrial / B2B", text: "Engineers in oil & gas waste 20% of their week on RFQ admin. I have 12 years in the industry and a Notion-fluent team." },
  { tag: "Energy / Content", text: "I want to monetize my expertise in energy and industrial systems through a digital product line under LabStory SG. Looking for the fastest path to first revenue." },
  { tag: "AI / Productized", text: "Procurement teams at SMBs in Southeast Asia struggle to evaluate technical specs from suppliers. I can read the specs, write the playbooks, and ship a productized service." },
];

const IntakeView = ({ onSubmit }) => {
  const [text, setText] = useState("");
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <Header step="Phase 0 / Intake" title="What's the opportunity?" />
      <div className="scroll-fade hide-scroll" style={{ padding: 24, flex: 1, display: "flex", flexDirection: "column", gap: 16, overflowY: "auto" }}>
        <p style={{ fontSize: 14, color: "#2F3437", lineHeight: 1.6, margin: 0 }}>
          Drop in a problem, a skill to monetize, or a market gap. Typos welcome — the agent corrects them.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type, paste, or tap an example below..."
          spellCheck="true" autoCorrect="on" autoCapitalize="sentences"
          style={{
            border: "1px solid #EAEAEA", borderRadius: 12, padding: 16,
            fontSize: 14, lineHeight: 1.5, color: "#111",
            background: "#FFFFFF", minHeight: 140, resize: "none",
          }}
        />
        <div>
          <div className="meta" style={{ marginBottom: 10 }}>Tap to use as starter</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {EXAMPLE_PROMPTS.map((ex, i) => (
              <button key={i} onClick={() => setText(ex.text)} style={{
                textAlign: "left", padding: "12px 14px", background: "#FFFFFF",
                border: "1px solid #EAEAEA", borderRadius: 10, cursor: "pointer",
                display: "flex", flexDirection: "column", gap: 6,
                transition: "border-color 200ms, background 200ms", fontFamily: "inherit",
              }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#111"; e.currentTarget.style.background = "#F9F9F8"; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = "#EAEAEA"; e.currentTarget.style.background = "#FFFFFF"; }}
              >
                <span className="meta" style={{ fontSize: 9, color: "#787774" }}>{ex.tag}</span>
                <span style={{ fontSize: 12, color: "#2F3437", lineHeight: 1.5 }}>{ex.text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div style={{ padding: "16px 24px 32px", borderTop: "1px solid #EAEAEA", flexShrink: 0 }}>
        <button disabled={text.trim().length < 10} onClick={() => onSubmit(text)} style={{
          width: "100%", padding: 16, background: text.trim().length < 10 ? "#787774" : "#111",
          color: "#fff", border: "none", borderRadius: 8, fontSize: 14, fontWeight: 600,
          cursor: text.trim().length < 10 ? "not-allowed" : "pointer", letterSpacing: "0.02em",
        }}>Run Intake →</button>
      </div>
    </div>
  );
};

// ----- QUESTIONS VIEW --------------------------------------------------
const QuestionsView = ({ questions, onSubmit, onBack }) => {
  const [answers, setAnswers] = useState(["", "", ""]);
  const allFilled = answers.every((a) => a.trim().length > 0);
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <Header step="Phase 0 / Perspective" title="Three questions" onBack={onBack} />
      <div className="scroll-fade hide-scroll" style={{ padding: 24, flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 20 }}>
        {questions.map((q, i) => (
          <div key={i}>
            <div className="meta" style={{ marginBottom: 6 }}>Question {i + 1}</div>
            <div style={{ fontSize: 14, color: "#111", lineHeight: 1.5, marginBottom: 8 }}>{q}</div>
            <textarea
              value={answers[i]}
              onChange={(e) => { const next = [...answers]; next[i] = e.target.value; setAnswers(next); }}
              placeholder="Your answer..."
              spellCheck="true" autoCorrect="on" autoCapitalize="sentences"
              style={{
                width: "100%", border: "1px solid #EAEAEA", borderRadius: 8,
                padding: 12, fontSize: 13, lineHeight: 1.5, color: "#111",
                background: "#FFFFFF", minHeight: 70, resize: "none",
              }}
            />
          </div>
        ))}
      </div>
      <div style={{ padding: "16px 24px 32px", borderTop: "1px solid #EAEAEA", flexShrink: 0 }}>
        <button disabled={!allFilled} onClick={() => onSubmit(answers)} style={{
          width: "100%", padding: 16, background: !allFilled ? "#787774" : "#111",
          color: "#fff", border: "none", borderRadius: 8, fontSize: 14, fontWeight: 600,
          cursor: !allFilled ? "not-allowed" : "pointer", letterSpacing: "0.02em",
        }}>Run Research →</button>
      </div>
    </div>
  );
};

// ----- RESEARCH VIEW ---------------------------------------------------
const ResearchView = ({ ideas, onSelect, onBack }) => (
  <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
    <Header step="Phase 1 / Three Ideas" title="Pick the one" onBack={onBack} />
    <div className="scroll-fade hide-scroll" style={{ padding: 24, flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 16 }}>
      {ideas.map((idea, i) => (
        <button key={i} onClick={() => onSelect(idea, i)} style={{
          textAlign: "left", padding: 20, background: "#FFFFFF",
          border: "1px solid #EAEAEA", borderRadius: 12, cursor: "pointer",
          display: "flex", flexDirection: "column", gap: 12, transition: "border-color 200ms",
        }}
          onMouseEnter={(e) => e.currentTarget.style.borderColor = "#111"}
          onMouseLeave={(e) => e.currentTarget.style.borderColor = "#EAEAEA"}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div className="meta">Idea {i + 1}</div>
              <div className="serif" style={{ fontSize: 20, color: "#111", marginTop: 4 }}>{idea.name}</div>
            </div>
            <div style={{ padding: "6px 10px", background: "#F7F6F3", borderRadius: 6, minWidth: 50, textAlign: "center" }}>
              <div className="mono" style={{ fontSize: 16, color: "#111", fontWeight: 600 }}>
                {idea.composite?.toFixed(1) || "—"}
              </div>
              <div className="meta" style={{ fontSize: 8 }}>SCORE</div>
            </div>
          </div>
          <div style={{ fontSize: 13, color: "#2F3437", lineHeight: 1.5 }}>{idea.pitch}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(idea.pillars || []).map((p) => (
              <span key={p} className="meta" style={{
                padding: "3px 8px", borderRadius: 9999,
                background: PILLARS[p]?.bg || "#F7F6F3",
                color: PILLARS[p]?.fg || "#787774", fontSize: 9,
              }}>{PILLARS[p]?.label || p}</span>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 12, borderTop: "1px solid #EAEAEA", fontSize: 11, color: "#787774" }}>
            <span>{idea.timeline}</span>
            <span className="mono">{idea.priceModel}</span>
          </div>
        </button>
      ))}
    </div>
  </div>
);

// ----- DEEP DIVE VIEW --------------------------------------------------
const DeepDiveView = ({ idea, deepDive, onFinalize, onBack }) => (
  <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
    <Header step="Phase 2 / Build Plan" title={idea.name} onBack={onBack} />
    <div className="scroll-fade hide-scroll" style={{ padding: 24, flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 20 }}>
      {deepDive.summary && <Section label="Plain English" body={deepDive.summary} />}
      {deepDive.offer && <Section label="Customer & Offer" body={deepDive.offer} />}
      {deepDive.pricing && <Section label="Pricing & Unit Economics" body={deepDive.pricing} />}
      {deepDive.mvp?.length > 0 && <SectionList label="MVP Build Steps" items={deepDive.mvp} numbered />}
      {deepDive.automations?.length > 0 && <SectionList label="Automation Hooks" items={deepDive.automations} />}
      {deepDive.plan?.length > 0 && <SectionList label="30 / 60 / 90 Plan" items={deepDive.plan} />}
      {deepDive.ethics && <Section label="Ethical Audit" body={deepDive.ethics} />}
    </div>
    <div style={{ padding: "16px 24px 32px", borderTop: "1px solid #EAEAEA", flexShrink: 0 }}>
      <button onClick={onFinalize} style={{
        width: "100%", padding: 16, background: "#111", color: "#fff",
        border: "none", borderRadius: 8, fontSize: 14, fontWeight: 600,
        cursor: "pointer", letterSpacing: "0.02em",
      }}>Generate Final Report →</button>
    </div>
  </div>
);

const Section = ({ label, body }) => (
  <div>
    <div className="meta" style={{ marginBottom: 6 }}>{label}</div>
    <div style={{ fontSize: 13, color: "#111", lineHeight: 1.6 }}>{body}</div>
  </div>
);

const SectionList = ({ label, items, numbered = false }) => (
  <div>
    <div className="meta" style={{ marginBottom: 8 }}>{label}</div>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {(items || []).map((item, i) => (
        <div key={i} style={{ display: "flex", gap: 10, fontSize: 13, color: "#111", lineHeight: 1.5 }}>
          <span className="mono" style={{ color: "#787774", flexShrink: 0, fontSize: 11, paddingTop: 2 }}>
            {numbered ? `${(i + 1).toString().padStart(2, "0")}` : "—"}
          </span>
          <span>{item}</span>
        </div>
      ))}
    </div>
  </div>
);

// ----- REPORT VIEW -----------------------------------------------------
const ReportView = ({ idea, problem, answers, deepDive, questions, onRestart }) => {
  const handleExportPDF = () => {
    const html = buildPrintableHTML({
      idea, problem, answers, deepDive, questions,
      today: new Date().toISOString().slice(0, 10),
    });
    const w = window.open("", "_blank");
    if (!w) {
      alert("Pop-up blocked. Allow pop-ups for this site, then try again.");
      return;
    }
    w.document.write(html);
    w.document.close();
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <Header step="Phase 3 / Final Report" title="Ready to ship" />
      <div className="scroll-fade hide-scroll" style={{ padding: 24, flex: 1, display: "flex", flexDirection: "column", gap: 20, overflowY: "auto" }}>
        <div style={{ padding: 20, background: "#FFFFFF", border: "1px solid #EAEAEA", borderRadius: 12 }}>
          <div className="meta">Plan Title</div>
          <div className="serif" style={{ fontSize: 22, color: "#111", marginTop: 4, marginBottom: 12 }}>
            {idea.name}
          </div>
          <div style={{ fontSize: 12, color: "#787774", lineHeight: 1.6 }}>{idea.pitch}</div>
        </div>
        <div style={{ padding: 20, background: "#F9F9F8", border: "1px solid #EAEAEA", borderRadius: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <Stat label="Composite Score" value={idea.composite?.toFixed(1) || "—"} suffix="/ 5.0" />
          <Stat label="First Revenue" value={idea.timeline} />
          <Stat label="Model" value={idea.priceModel} mono />
        </div>
        <div style={{ padding: 16, background: "#FFFFFF", border: "1px solid #EAEAEA", borderRadius: 12 }}>
          <div className="meta" style={{ marginBottom: 8 }}>What's in the PDF</div>
          <div style={{ fontSize: 12, color: "#2F3437", lineHeight: 1.7 }}>
            Cover · Executive summary · Customer journey diagram · Business model · MVP roadmap · Automation architecture · 30/60/90 timeline · Scorecard chart · Ethical audit · References
          </div>
        </div>
      </div>
      <div style={{ padding: "16px 24px 32px", borderTop: "1px solid #EAEAEA", flexShrink: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        <button onClick={handleExportPDF} style={{
          width: "100%", padding: 16, background: "#111", color: "#fff",
          border: "none", borderRadius: 8, fontSize: 14, fontWeight: 600,
          cursor: "pointer", letterSpacing: "0.02em",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <rect x="2" y="2" width="10" height="10" rx="1" stroke="#fff" strokeWidth="1.5" />
            <path d="M5 7h4M5 9h4M5 5h2" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          Open Print-to-PDF Report
        </button>
        <button onClick={onRestart} style={{
          width: "100%", padding: 12, background: "transparent",
          color: "#787774", border: "none", fontSize: 12, fontWeight: 500,
          cursor: "pointer", letterSpacing: "0.04em", textTransform: "uppercase",
        }}>New Session</button>
      </div>
    </div>
  );
};

const Stat = ({ label, value, suffix, mono }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
    <span className="meta">{label}</span>
    <span style={{ fontFamily: mono ? "Geist Mono, monospace" : "Instrument Serif, serif", fontSize: mono ? 13 : 18, color: "#111" }}>
      {value}{suffix && <span style={{ fontSize: 12, color: "#787774", marginLeft: 4 }}>{suffix}</span>}
    </span>
  </div>
);

// ----- HTML ESCAPE HELPERS ---------------------------------------------
function escapeHTML(str) {
  if (str == null) return "";
  return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ----- PRINTABLE HTML BUILDER (LAYMAN-FRIENDLY, FULLY ILLUSTRATED) ------
function buildPrintableHTML({ idea, problem, answers, deepDive, questions, today }) {
  const scores = idea.scores || {};
  const scoreEntries = [
    ["Ease of Execution", scores.execution || 0, "How fast you can launch and start making money."],
    ["Ethical Soundness", scores.ethics || 0, "Whether the business does right by customers — no tricks, no extraction."],
    ["Real-World Impact", scores.impact || 0, "How meaningfully it solves a real problem people pay for."],
    ["Automation Potential", scores.automation || 0, "How much of the work can run itself while you sleep."],
    ["Innovation Factor", scores.innovation || 0, "Whether this is a fresh angle or another me-too product."],
    ["Future Development", scores.future || 0, "Whether this can grow into something bigger over 3-5 years."],
  ];

  // ---- HERO ILLUSTRATION (cover) ----
  const heroSVG = `
    <svg viewBox="0 0 600 280" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      <defs>
        <pattern id="dots" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#EAEAEA" />
        </pattern>
      </defs>
      <rect width="600" height="280" fill="url(#dots)" opacity="0.5" />
      <circle cx="120" cy="140" r="60" fill="#FBF3DB" opacity="0.6" />
      <circle cx="480" cy="140" r="60" fill="#E1F3FE" opacity="0.5" />
      <path d="M120 140 Q300 60 480 140" stroke="#111" stroke-width="1.5" fill="none" stroke-dasharray="0" />
      <circle cx="120" cy="140" r="6" fill="#111" />
      <circle cx="300" cy="100" r="5" fill="#9F2F2D" />
      <circle cx="480" cy="140" r="6" fill="#346538" />
      <text x="120" y="220" text-anchor="middle" font-family="Geist Mono, monospace" font-size="9" fill="#787774" letter-spacing="1.5">PROBLEM</text>
      <text x="300" y="80" text-anchor="middle" font-family="Geist Mono, monospace" font-size="9" fill="#787774" letter-spacing="1.5">SHIP IT</text>
      <text x="480" y="220" text-anchor="middle" font-family="Geist Mono, monospace" font-size="9" fill="#787774" letter-spacing="1.5">REVENUE</text>
    </svg>
  `;

  // ---- CUSTOMER PERSONA CARD ----
  const personaSVG = `
    <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      <rect width="200" height="200" fill="#FBF3DB" />
      <circle cx="100" cy="80" r="32" fill="#111" />
      <path d="M40 200 Q40 130 100 130 Q160 130 160 200" fill="#111" />
      <circle cx="155" cy="55" r="14" fill="#FFFFFF" stroke="#111" stroke-width="1.5" />
      <text x="155" y="59" text-anchor="middle" font-family="Geist Mono, monospace" font-size="13" fill="#111" font-weight="600">!</text>
    </svg>
  `;

  // ---- MONEY FLOW DIAGRAM ----
  const moneyFlowSVG = `
    <svg viewBox="0 0 800 220" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      <defs>
        <marker id="moneyArrow" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto">
          <path d="M0,0 L0,10 L10,5 z" fill="#346538" />
        </marker>
      </defs>
      <!-- Customer -->
      <circle cx="100" cy="110" r="55" fill="#FBF3DB" />
      <circle cx="100" cy="95" r="14" fill="#111" />
      <path d="M75 135 Q75 115 100 115 Q125 115 125 135" fill="#111" />
      <text x="100" y="180" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="#787774" letter-spacing="1">YOUR CUSTOMER</text>
      <!-- Arrow + price label -->
      <path d="M170 110 L300 110" stroke="#346538" stroke-width="2" marker-end="url(#moneyArrow)" />
      <text x="235" y="100" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="#346538" font-weight="600">PAYS YOU</text>
      <!-- Product/Service box -->
      <rect x="320" y="65" width="160" height="90" rx="8" fill="#FFFFFF" stroke="#111" stroke-width="1.5" />
      <text x="400" y="100" text-anchor="middle" font-family="Newsreader, serif" font-size="14" fill="#111">Your Offer</text>
      <text x="400" y="125" text-anchor="middle" font-family="Geist Mono, monospace" font-size="9" fill="#787774">delivers value</text>
      <!-- Arrow to revenue -->
      <path d="M490 110 L620 110" stroke="#346538" stroke-width="2" marker-end="url(#moneyArrow)" />
      <text x="555" y="100" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="#346538" font-weight="600">YOU KEEP</text>
      <!-- Bank/Wallet -->
      <rect x="640" y="70" width="120" height="80" rx="8" fill="#EDF3EC" stroke="#346538" stroke-width="1.5" />
      <text x="700" y="105" text-anchor="middle" font-family="Newsreader, serif" font-size="16" fill="#111">$</text>
      <text x="700" y="130" text-anchor="middle" font-family="Geist Mono, monospace" font-size="9" fill="#787774">REVENUE</text>
      <text x="700" y="180" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="#787774" letter-spacing="1">YOUR ACCOUNT</text>
    </svg>
  `;

  // ---- CUSTOMER JOURNEY (5 steps with icons) ----
  const journeySteps = [
    { label: "See", desc: "They notice you" },
    { label: "Click", desc: "They visit you" },
    { label: "Try", desc: "They sign up" },
    { label: "Pay", desc: "They buy" },
    { label: "Stay", desc: "They keep paying" },
  ];
  const journeySVG = `
    <svg viewBox="0 0 800 200" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      <defs>
        <marker id="jArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,0 L0,8 L8,4 z" fill="#111" />
        </marker>
      </defs>
      ${journeySteps.map((step, i) => {
        const x = 80 + i * 160;
        const colors = ["#FBF3DB", "#FDEBEC", "#E1F3FE", "#EDF3EC", "#F7F6F3"];
        return `
          <g>
            <circle cx="${x}" cy="60" r="28" fill="${colors[i]}" stroke="#111" stroke-width="1.5" />
            <text x="${x}" y="66" text-anchor="middle" font-family="Newsreader, serif" font-size="14" fill="#111">${i + 1}</text>
            <text x="${x}" y="115" text-anchor="middle" font-family="Newsreader, serif" font-size="14" fill="#111">${step.label}</text>
            <text x="${x}" y="135" text-anchor="middle" font-family="Geist, sans-serif" font-size="10" fill="#787774">${step.desc}</text>
            ${i < journeySteps.length - 1 ? `<path d="M${x + 30} 60 L${x + 130} 60" stroke="#111" stroke-width="1.5" marker-end="url(#jArrow)" />` : ""}
          </g>
        `;
      }).join("")}
    </svg>
  `;

  // ---- ROBOT/AUTOMATION ILLUSTRATION ----
  const robotSVG = `
    <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      <rect width="200" height="200" fill="#EDF3EC" />
      <line x1="100" y1="40" x2="100" y2="55" stroke="#111" stroke-width="2" />
      <circle cx="100" cy="36" r="6" fill="#9F2F2D" />
      <rect x="55" y="55" width="90" height="80" rx="10" fill="#FFFFFF" stroke="#111" stroke-width="2" />
      <circle cx="80" cy="85" r="6" fill="#111" />
      <circle cx="120" cy="85" r="6" fill="#111" />
      <rect x="80" y="105" width="40" height="6" rx="2" fill="#111" />
      <rect x="70" y="135" width="60" height="40" rx="6" fill="#111" />
      <rect x="40" y="80" width="15" height="35" rx="3" fill="#111" />
      <rect x="145" y="80" width="15" height="35" rx="3" fill="#111" />
    </svg>
  `;

  // ---- AUTOMATION ARCHITECTURE (numbered flows) ----
  const automationItems = (deepDive.automations || []).slice(0, 5);
  const automationSVG = `
    <svg viewBox="0 0 800 ${automationItems.length * 70 + 20}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      ${automationItems.map((a, i) => {
        const y = 20 + i * 70;
        const text = a.length > 90 ? a.slice(0, 90) + "..." : a;
        return `
          <g>
            <circle cx="40" cy="${y + 20}" r="16" fill="#EDF3EC" stroke="#346538" stroke-width="1.5" />
            <text x="40" y="${y + 24}" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="#346538" font-weight="600">${i + 1}</text>
            <line x1="60" y1="${y + 20}" x2="100" y2="${y + 20}" stroke="#346538" stroke-width="1.5" stroke-dasharray="3,3" />
            <rect x="100" y="${y}" width="680" height="40" rx="6" fill="#F9F9F8" stroke="#EAEAEA" stroke-width="1" />
            <text x="115" y="${y + 25}" font-family="Geist, sans-serif" font-size="12" fill="#111">${escapeHTML(text)}</text>
          </g>
        `;
      }).join("")}
    </svg>
  `;

  // ---- 30 / 60 / 90 TIMELINE ----
  const planItems = deepDive.plan || [];
  const timelineSVG = `
    <svg viewBox="0 0 800 220" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      <line x1="100" y1="100" x2="700" y2="100" stroke="#111" stroke-width="1.5" />
      ${["Day 0-30", "Day 31-60", "Day 61-90"].map((label, i) => {
        const x = 100 + i * 300;
        const colors = ["#FBF3DB", "#E1F3FE", "#EDF3EC"];
        const captions = ["BUILD", "SELL", "GROW"];
        const text = (planItems[i] || "").replace(/^Day \d+-\d+:?\s*/i, "").slice(0, 100);
        return `
          <g>
            <circle cx="${x}" cy="100" r="18" fill="${colors[i]}" stroke="#111" stroke-width="1.5" />
            <text x="${x}" y="106" text-anchor="middle" font-family="Newsreader, serif" font-size="13" fill="#111" font-weight="600">${i + 1}</text>
            <text x="${x}" y="60" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10" fill="#111" font-weight="600" letter-spacing="1.5">${captions[i]}</text>
            <text x="${x}" y="78" text-anchor="middle" font-family="Geist Mono, monospace" font-size="9" fill="#787774">${label.toUpperCase()}</text>
            <foreignObject x="${x - 95}" y="135" width="190" height="80">
              <div xmlns="http://www.w3.org/1999/xhtml" style="font-family: Geist, sans-serif; font-size: 11px; line-height: 1.5; color: #2F3437; text-align: center;">
                ${escapeHTML(text)}${(planItems[i] || "").length > 100 ? "..." : ""}
              </div>
            </foreignObject>
          </g>
        `;
      }).join("")}
    </svg>
  `;

  // ---- WEEK-BY-WEEK ROADMAP (12 weeks, Gantt-style) ----
  const weekRoadmapSVG = `
    <svg viewBox="0 0 800 280" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      ${Array.from({ length: 12 }, (_, i) => {
        const x = 80 + i * 58;
        return `
          <line x1="${x}" y1="20" x2="${x}" y2="260" stroke="#F0F0EE" stroke-width="1" />
          <text x="${x}" y="14" text-anchor="middle" font-family="Geist Mono, monospace" font-size="8" fill="#787774">W${i + 1}</text>
        `;
      }).join("")}
      ${[
        { label: "Setup & Build", start: 0, end: 4, color: "#FBF3DB", row: 30 },
        { label: "Soft Launch", start: 3, end: 6, color: "#FDEBEC", row: 80 },
        { label: "First 10 Customers", start: 5, end: 9, color: "#E1F3FE", row: 130 },
        { label: "Iterate & Refine", start: 6, end: 11, color: "#EDF3EC", row: 180 },
        { label: "Scale Channels", start: 9, end: 12, color: "#F7F6F3", row: 230 },
      ].map((bar) => {
        const x = 80 + bar.start * 58;
        const w = (bar.end - bar.start) * 58 - 4;
        return `
          <rect x="${x}" y="${bar.row}" width="${w}" height="32" rx="4" fill="${bar.color}" stroke="#111" stroke-width="1" />
          <text x="${x + 12}" y="${bar.row + 21}" font-family="Geist, sans-serif" font-size="11" fill="#111" font-weight="500">${bar.label}</text>
        `;
      }).join("")}
    </svg>
  `;

  // ---- SCORECARD BAR CHART ----
  const scoreChartSVG = `
    <svg viewBox="0 0 600 300" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;">
      ${scoreEntries.map(([label, val], i) => {
        const y = 20 + i * 44;
        const barWidth = (val / 5) * 380;
        return `
          <g>
            <text x="0" y="${y + 18}" font-family="Geist, sans-serif" font-size="12" fill="#111" font-weight="500">${escapeHTML(label)}</text>
            <rect x="190" y="${y + 4}" width="380" height="20" rx="3" fill="#F0F0EE" />
            <rect x="190" y="${y + 4}" width="${barWidth}" height="20" rx="3" fill="#111" />
            <text x="580" y="${y + 18}" text-anchor="end" font-family="Geist Mono, monospace" font-size="11" fill="#111" font-weight="600">${val}/5</text>
          </g>
        `;
      }).join("")}
    </svg>
  `;

  const qaBlock = (questions || []).map((q, i) => `
    <div class="qa-block">
      <div class="meta">Q${i + 1}</div>
      <p class="question">${escapeHTML(q)}</p>
      <p class="answer">${escapeHTML((answers || [])[i] || "")}</p>
    </div>
  `).join("");

  const mvpList = (deepDive.mvp || []).map((s) => `<li><span>${escapeHTML(s)}</span></li>`).join("");
  const autoList = (deepDive.automations || []).map((s) => `<li><span>${escapeHTML(s)}</span></li>`).join("");
  const refsList = (idea.refs || []).map((r) => `<li><span>${escapeHTML(r)}</span></li>`).join("") || "<li><span>Live research conducted via web search during the research phase.</span></li>";
  const pillarPills = (idea.pillars || []).map((p) => `<span class="pill" style="background:${PILLARS[p]?.bg || "#F7F6F3"};color:${PILLARS[p]?.fg || "#111"};">${PILLARS[p]?.label || p}</span>`).join("");

  // First 3 moves — extracted from MVP list
  const firstMoves = (deepDive.mvp || []).slice(0, 3);
  const firstMovesHTML = firstMoves.map((m, i) => `
    <div class="move-card">
      <div class="move-num">${String(i + 1).padStart(2, "0")}</div>
      <div class="move-text">${escapeHTML(m)}</div>
    </div>
  `).join("");

  // Glossary
  const glossary = [
    ["MVP", "Minimum Viable Product. The simplest version you can ship today and start charging for. Skip the bells and whistles."],
    ["LTV", "Lifetime Value. How much one customer pays you over the entire time they stick around. Higher is better."],
    ["Margin", "How much money you keep after costs. If you sell something for $100 and it costs $30 to deliver, your margin is $70."],
    ["Automation", "Software doing tasks for you without your involvement. Cron jobs, Zapier flows, AI agents. Earns you money while you sleep."],
    ["Composite Score", "Average rating across the six things we judged this idea on. Out of 5. Above 4.0 is strong."],
    ["Pillar", "Which of the four business categories this fits: Digital/SaaS, Service, Physical, or Tech-Enabled Hybrid."],
    ["Conversion", "When a stranger becomes a paying customer. The moment money changes hands."],
    ["Compliance", "Following the rules — data privacy, payment laws, industry regulations. Boring but expensive to skip."],
  ];
  const glossaryHTML = glossary.map(([term, def]) => `
    <div class="gloss-item">
      <div class="gloss-term">${term}</div>
      <div class="gloss-def">${def}</div>
    </div>
  `).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHTML(idea.name)} — Business Plan</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Newsreader:wght@400;500;600&family=Instrument+Serif&family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
  <style>
    @page { size: A4; margin: 18mm 16mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Geist', sans-serif; color: #111; line-height: 1.6; background: #F7F6F3; padding: 40px 20px; }
    .doc { max-width: 820px; margin: 0 auto; background: #FFFFFF; padding: 60px 60px 80px; border-radius: 4px; box-shadow: 0 4px 24px rgba(0,0,0,0.04); }
    .meta { font-family: 'Geist Mono', monospace; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: #787774; }
    h1 { font-family: 'Newsreader', serif; font-size: 56px; line-height: 1; letter-spacing: -0.02em; margin: 16px 0 12px; font-weight: 500; color: #111; }
    h2 { font-family: 'Newsreader', serif; font-size: 30px; margin: 56px 0 8px; font-weight: 500; letter-spacing: -0.01em; color: #111; }
    h2 + .subtitle { font-size: 14px; color: #787774; margin: 0 0 20px; line-height: 1.5; font-style: italic; font-family: 'Newsreader', serif; }
    h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #787774; margin: 24px 0 8px; font-family: 'Geist Mono', monospace; font-weight: 500; }
    p { font-size: 14px; line-height: 1.7; color: #2F3437; margin: 12px 0; }
    .lead { font-size: 17px; line-height: 1.6; color: #2F3437; margin-top: 16px; }
    .stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 32px 0; }
    .stat { padding: 16px; border: 1px solid #EAEAEA; border-radius: 8px; background: #FFFFFF; }
    .stat-label { font-family: 'Geist Mono', monospace; font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; color: #787774; }
    .stat-value { font-family: 'Newsreader', serif; font-size: 22px; margin-top: 4px; color: #111; line-height: 1.2; }
    .stat-value-sm { font-family: 'Geist', sans-serif; font-size: 13px; margin-top: 6px; color: #111; line-height: 1.4; font-weight: 500; }
    .stat-suffix { font-size: 11px; color: #787774; margin-left: 4px; font-family: 'Geist Mono', monospace; }
    .pill { display: inline-block; padding: 4px 10px; border-radius: 9999px; font-family: 'Geist Mono', monospace; font-size: 9px; text-transform: uppercase; letter-spacing: 0.06em; margin-right: 6px; margin-bottom: 6px; }
    ol, ul { padding-left: 0; list-style: none; margin: 16px 0; }
    ol { counter-reset: li-counter; }
    ol li { counter-increment: li-counter; }
    ol li::before { content: counter(li-counter, decimal-leading-zero); font-family: 'Geist Mono', monospace; font-size: 10px; color: #787774; flex-shrink: 0; padding-top: 3px; min-width: 28px; }
    ul li::before { content: "—"; font-family: 'Geist Mono', monospace; color: #787774; flex-shrink: 0; padding-top: 0; min-width: 18px; }
    li { padding: 10px 0; border-bottom: 1px solid #F0F0EE; font-size: 13px; line-height: 1.6; display: flex; gap: 8px; color: #111; }
    .diagram { margin: 20px 0 32px; padding: 24px; background: #FBFBFA; border: 1px solid #EAEAEA; border-radius: 8px; }
    .diagram-caption { font-family: 'Geist Mono', monospace; font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; color: #787774; margin-top: 12px; text-align: center; }
    .qa-block { padding: 16px 20px; background: #FBFBFA; border-left: 2px solid #111; margin: 12px 0; }
    .qa-block .question { font-size: 13px; color: #111; margin: 4px 0 8px; font-weight: 500; line-height: 1.5; }
    .qa-block .answer { font-size: 13px; color: #2F3437; margin: 0; line-height: 1.6; }
    .cover-block { padding-bottom: 48px; border-bottom: 1px solid #EAEAEA; }
    .footer { margin-top: 80px; padding-top: 24px; border-top: 1px solid #EAEAEA; font-size: 11px; color: #787774; text-align: center; font-family: 'Geist Mono', monospace; letter-spacing: 0.06em; }
    .print-btn { position: fixed; top: 20px; right: 20px; padding: 12px 24px; background: #111; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; font-family: 'Geist', sans-serif; font-weight: 600; box-shadow: 0 4px 12px rgba(0,0,0,0.15); z-index: 9999; display: flex; align-items: center; gap: 8px; }
    .print-btn:hover { background: #333; }
    /* Plain English callout box */
    .plain-english { background: #FBF3DB; border-left: 3px solid #956400; padding: 20px 24px; margin: 20px 0; border-radius: 0 8px 8px 0; }
    .plain-english .meta { color: #956400; margin-bottom: 8px; }
    .plain-english p { font-family: 'Newsreader', serif; font-size: 17px; line-height: 1.6; color: #2F3437; margin: 0; }
    /* Persona card */
    .persona-card { display: grid; grid-template-columns: 180px 1fr; gap: 24px; align-items: start; padding: 24px; background: #FBFBFA; border: 1px solid #EAEAEA; border-radius: 8px; margin: 20px 0; }
    .persona-card .meta { margin-bottom: 6px; }
    .persona-card h4 { font-family: 'Newsreader', serif; font-size: 22px; margin: 0 0 12px; font-weight: 500; }
    .persona-card p { margin: 6px 0; font-size: 13px; line-height: 1.5; }
    /* Two-column layout for some sections */
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; align-items: start; margin: 24px 0; }
    /* Move cards (First 3 Moves) */
    .moves { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 24px 0; }
    .move-card { padding: 20px; background: #FFFFFF; border: 1px solid #111; border-radius: 8px; }
    .move-num { font-family: 'Geist Mono', monospace; font-size: 24px; color: #111; font-weight: 600; margin-bottom: 12px; }
    .move-text { font-size: 13px; line-height: 1.5; color: #2F3437; }
    /* Score breakdown rows */
    .score-row { display: grid; grid-template-columns: 200px 1fr 50px; gap: 16px; align-items: center; padding: 12px 0; border-bottom: 1px solid #F0F0EE; }
    .score-bar-wrap { background: #F0F0EE; border-radius: 3px; height: 14px; overflow: hidden; }
    .score-bar { height: 100%; background: #111; border-radius: 3px; }
    .score-row .label { font-size: 12px; font-weight: 500; }
    .score-row .desc { font-size: 11px; color: #787774; line-height: 1.4; margin-top: 2px; }
    .score-row .value { font-family: 'Geist Mono', monospace; font-size: 12px; font-weight: 600; text-align: right; }
    /* Glossary */
    .gloss-item { padding: 14px 0; border-bottom: 1px solid #F0F0EE; }
    .gloss-term { font-family: 'Geist Mono', monospace; font-size: 11px; color: #111; font-weight: 600; letter-spacing: 0.06em; margin-bottom: 4px; }
    .gloss-def { font-size: 13px; line-height: 1.6; color: #2F3437; }
    /* Risk callout */
    .risk-card { padding: 20px 24px; background: #FDEBEC; border-left: 3px solid #9F2F2D; border-radius: 0 8px 8px 0; margin: 20px 0; }
    .risk-card .meta { color: #9F2F2D; margin-bottom: 8px; }
    .risk-card p { font-size: 14px; line-height: 1.6; color: #2F3437; margin: 0; }
    @media print {
      body { padding: 0; background: #FFFFFF; }
      .doc { box-shadow: none; padding: 0; max-width: 100%; }
      .print-btn { display: none; }
      h2 { page-break-after: avoid; }
      .diagram, .qa-block, .persona-card, .move-card, .gloss-item, .plain-english, .risk-card { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <button class="print-btn" onclick="window.print()">
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d="M3 5V2h8v3M3 11h8v2H3v-2z" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="1" y="5" width="12" height="6" rx="1" stroke="#fff" stroke-width="1.5"/>
    </svg>
    Save as PDF
  </button>
  <div class="doc">

    <section class="cover-block">
      <div class="meta">Business Plan / ${escapeHTML(today)}</div>
      <h1>${escapeHTML(idea.name)}</h1>
      <p class="lead">${escapeHTML(idea.pitch)}</p>
      <div style="margin-top: 16px;">${pillarPills}</div>
      <div class="stat-grid">
        <div class="stat">
          <div class="stat-label">Composite</div>
          <div class="stat-value">${idea.composite?.toFixed(1) || "—"}<span class="stat-suffix">/ 5.0</span></div>
        </div>
        <div class="stat">
          <div class="stat-label">First Revenue</div>
          <div class="stat-value-sm">${escapeHTML(idea.timeline || "—")}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Model</div>
          <div class="stat-value-sm" style="font-family: 'Geist Mono', monospace; font-size: 12px;">${escapeHTML(idea.priceModel || "—")}</div>
        </div>
      </div>
      <div class="diagram">
        ${heroSVG}
        <div class="diagram-caption">From Problem to Revenue</div>
      </div>
    </section>

    <h2>In Plain English</h2>
    <p class="subtitle">If you only read one section, read this one.</p>
    <div class="plain-english">
      <div class="meta">The TL;DR</div>
      <p>${escapeHTML(deepDive.summary)}</p>
    </div>

    <h2>01 — Who You're Selling To</h2>
    <p class="subtitle">Every business needs a customer. Here's yours.</p>
    <div class="persona-card">
      <div>${personaSVG}</div>
      <div>
        <div class="meta">Your Customer</div>
        <h4>The person who pays you</h4>
        <p>${escapeHTML(deepDive.offer)}</p>
      </div>
    </div>

    <h2>02 — How the Money Flows</h2>
    <p class="subtitle">Where revenue comes from and what you keep.</p>
    <div class="diagram">
      ${moneyFlowSVG}
      <div class="diagram-caption">Customer → Offer → Revenue</div>
    </div>
    <p>${escapeHTML(deepDive.pricing)}</p>

    <h2>03 — Your Customer's Journey</h2>
    <p class="subtitle">How a stranger becomes a paying customer in five steps.</p>
    <div class="diagram">
      ${journeySVG}
      <div class="diagram-caption">From First Glance to Loyal Buyer</div>
    </div>

    <h2>04 — Your Strategic Edge</h2>
    <p class="subtitle">What makes this work specifically for you.</p>
    <h3>The Problem You're Solving</h3>
    <p>${escapeHTML(problem)}</p>
    <h3>Your Perspective</h3>
    ${qaBlock}

    <h2>05 — How You'll Build It</h2>
    <p class="subtitle">The exact steps to get from zero to launched.</p>
    <ol>${mvpList}</ol>

    <h2>06 — How It Runs Itself</h2>
    <p class="subtitle">The robots that work while you sleep.</p>
    <div class="two-col">
      <div>
        <p>Automation is software doing the boring stuff so you don't have to. Every business has tasks that repeat — sending emails, processing payments, updating records. The right tools handle these without you lifting a finger.</p>
        <p style="margin-top: 12px;">Below: the specific automation hooks built into this business.</p>
      </div>
      <div>${robotSVG}</div>
    </div>
    <div class="diagram">
      ${automationSVG}
      <div class="diagram-caption">Trigger → Tool → Action (each one runs automatically)</div>
    </div>
    <ul>${autoList}</ul>

    <h2>07 — Your 90-Day Roadmap</h2>
    <p class="subtitle">What happens in the first three months.</p>
    <div class="diagram">
      ${timelineSVG}
      <div class="diagram-caption">Build → Sell → Grow</div>
    </div>

    <h2>08 — Your 12-Week Playbook</h2>
    <p class="subtitle">Week-by-week, what's running in parallel.</p>
    <div class="diagram">
      ${weekRoadmapSVG}
      <div class="diagram-caption">Five Workstreams Across 12 Weeks</div>
    </div>

    <h2>09 — How Strong Is This Idea?</h2>
    <p class="subtitle">We scored it on six things. Composite: <strong>${idea.composite?.toFixed(1) || "—"} / 5.0</strong>.</p>
    ${scoreEntries.map(([label, val, desc]) => `
      <div class="score-row">
        <div>
          <div class="label">${escapeHTML(label)}</div>
          <div class="desc">${escapeHTML(desc)}</div>
        </div>
        <div class="score-bar-wrap"><div class="score-bar" style="width: ${(val / 5) * 100}%"></div></div>
        <div class="value">${val} / 5</div>
      </div>
    `).join("")}

    <h2>10 — What Could Go Wrong</h2>
    <p class="subtitle">Honest risks. Read this before you commit money.</p>
    <div class="risk-card">
      <div class="meta">Risk &amp; Ethical Audit</div>
      <p>${escapeHTML(deepDive.ethics)}</p>
    </div>

    <h2>11 — Your First 3 Moves</h2>
    <p class="subtitle">If you do nothing else this week, do these.</p>
    <div class="moves">${firstMovesHTML}</div>

    <h2>12 — Glossary</h2>
    <p class="subtitle">Plain definitions for any business jargon used above.</p>
    ${glossaryHTML}

    <h2>13 — Sources</h2>
    <p class="subtitle">Where the research came from.</p>
    <ul>${refsList}</ul>

    <div class="footer">
      Generated by Business-Support-Agent · LabStory SG · ${escapeHTML(today)}
    </div>
  </div>
</body>
</html>`;
}

// ----- MAIN APP --------------------------------------------------------
export default function App() {
  const [phase, setPhase] = useState(PHASES.LOCK);
  const [problem, setProblem] = useState("");
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [ideas, setIdeas] = useState([]);
  const [selectedIdea, setSelectedIdea] = useState(null);
  const [deepDive, setDeepDive] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState("");
  const [error, setError] = useState("");

  const handleIntake = async (text) => {
    setProblem(text);
    setLoading(true); setLoadingLabel("Reading the brief"); setError("");
    try {
      const res = await callClaude([{
        role: "user",
        content: `User submitted this opportunity (interpret typos charitably):\n\n"${text}"\n\nReturn ONLY a JSON array of exactly 3 strategic questions. Pick from: core strength/unfair advantage, time/capital budget, target customer, geography/regulation, risk appetite, what's broken in the market, brand fit with LabStory. Each one sentence, mobile-friendly, no preamble. Format: ["q1","q2","q3"]`,
      }]);
      const qs = extractJSON(res);
      setQuestions(qs);
      setPhase(PHASES.QUESTIONS);
    } catch (e) { setError(e.message || "Couldn't generate questions"); }
    finally { setLoading(false); }
  };

  const handleAnswers = async (ans) => {
    setAnswers(ans);
    setLoading(true); setLoadingLabel("Live research sweep"); setError("");
    try {
      const qa = questions.map((q, i) => `Q: ${q}\nA: ${ans[i]}`).join("\n\n");
      const res = await callClaude([{
        role: "user",
        content: `Problem: ${problem}\n\nPerspective:\n${qa}\n\nUse web search briefly. Return ONLY a compact JSON array of exactly 3 ideas. Keep ALL strings short. Schema:\n[{"name":"<6 words max>","pitch":"<one short sentence>","priceModel":"<short e.g. $49/mo SaaS>","pillars":["digital"|"service"|"physical"|"hybrid"],"timeline":"<short e.g. 14 days>","scores":{"execution":1-5,"ethics":1-5,"impact":1-5,"automation":1-5,"innovation":1-5,"future":1-5},"composite":<avg>,"refs":["<source name + URL, max 2>"]}]\n\nMax 1 pillar tag per idea. Max 2 refs per idea. No prose outside the array.`,
      }], true);
      setIdeas(extractJSON(res));
      setPhase(PHASES.RESEARCH);
    } catch (e) { setError(e.message || "Couldn't run research"); }
    finally { setLoading(false); }
  };

  const handleSelect = async (idea) => {
    setSelectedIdea(idea);
    setLoading(true); setLoadingLabel("Building MVP plan"); setError("");
    try {
      const res = await callClaude([{
        role: "user",
        content: `Idea: ${JSON.stringify(idea)}\n\nProblem: ${problem}\n\nReturn ONLY a compact JSON object. Be ruthlessly concise — every string max 200 chars, every list item max 100 chars. ALL keys are required. Schema:\n{"summary":"<2 short sentences>","offer":"<who, what, why now — 2 sentences>","pricing":"<price + margin + LTV — 2 sentences>","mvp":["<step + tool>","<step + tool>","<step + tool>","<step + tool>"],"automations":["<Trigger → Tool → Action>","<Trigger → Tool → Action>","<Trigger → Tool → Action>"],"plan":["Day 0-30: <very short>","Day 31-60: <very short>","Day 61-90: <very short>"],"ethics":"<value? risks? compliance? — 2 sentences>"}\n\nMUST include all 7 keys. ASCII only. No prose outside JSON. Keep every string short — output gets cut off if you ramble.`,
      }]);
      setDeepDive(extractJSON(res));
      setPhase(PHASES.DEEPDIVE);
    } catch (e) { setError(e.message || "Couldn't build the plan"); }
    finally { setLoading(false); }
  };

  const handleRestart = () => {
    setPhase(PHASES.INTAKE);
    setProblem(""); setQuestions([]); setAnswers([]);
    setIdeas([]); setSelectedIdea(null); setDeepDive(null); setError("");
  };

  const renderContent = () => {
    if (loading) return <Loading label={loadingLabel} />;
    if (error) return <ErrorView error={error} onRetry={() => setError("")} />;
    switch (phase) {
      case PHASES.LOCK: return <LockScreen onUnlock={() => setPhase(PHASES.INTAKE)} />;
      case PHASES.INTAKE: return <IntakeView onSubmit={handleIntake} />;
      case PHASES.QUESTIONS: return <QuestionsView questions={questions} onSubmit={handleAnswers} onBack={() => setPhase(PHASES.INTAKE)} />;
      case PHASES.RESEARCH: return <ResearchView ideas={ideas} onSelect={handleSelect} onBack={() => setPhase(PHASES.QUESTIONS)} />;
      case PHASES.DEEPDIVE: return <DeepDiveView idea={selectedIdea} deepDive={deepDive} onFinalize={() => setPhase(PHASES.REPORT)} onBack={() => setPhase(PHASES.RESEARCH)} />;
      case PHASES.REPORT: return <ReportView idea={selectedIdea} problem={problem} answers={answers} deepDive={deepDive} questions={questions} onRestart={handleRestart} />;
      default: return null;
    }
  };

  return (
    <>
      <GlobalStyles />
      <PhoneFrame>{renderContent()}</PhoneFrame>
    </>
  );
}
