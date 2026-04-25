# Business Support Agent

Smartphone-style AI for ethical, executable business plans.
Built for Joseph Sheen / LabStory SG.

**Passcode:** `2471`
**AI Backend:** Google Gemini 2.0 Flash (free tier — no credit card needed)
**Hosting:** Vercel (free tier)

---

## Total cost: $0

- **Gemini API:** Free up to 1,500 requests/day. No card required.
- **Vercel:** Free hobby plan covers this fully.
- **GitHub:** Free.

---

## File map

```
business-support-agent/
├── api/
│   └── ask.js            # Vercel serverless proxy (translates to Gemini API)
├── src/
│   ├── App.jsx           # Main React component
│   └── main.jsx          # React entry point
├── index.html            # HTML shell
├── package.json          # Dependencies
├── vite.config.js        # Vite build config
├── vercel.json           # Pins serverless function timeout
├── .gitignore
└── README.md             # This file
```

---

## Customization

- **Change passcode:** edit `PASSCODE = "2471"` in `src/App.jsx`
- **Change Gemini model:** edit `GEMINI_MODEL` in `api/ask.js` — try `gemini-2.0-flash-exp` for newer, or `gemini-1.5-pro` for higher quality (slower, may need paid tier)
- **Disable web search note:** remove the `if (tools)` block in `api/ask.js`

---

Built with: React 18, Vite 5, Vercel Serverless, Google Gemini API.
