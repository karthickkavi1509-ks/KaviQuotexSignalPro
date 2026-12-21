
import express from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    cb(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype));
  }
});

app.use(express.static(__dirname));

app.get("/health", (req, res) => {
  res.json({ status: "OK" });
});

app.use("/api/", rateLimit({
  windowMs: 60000,
  limit: 8
}));

app.post("/api/analyze", upload.single("chart"), async (req, res) => {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({
        error: "AI API key is not configured."
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: "Please upload chart screenshot."
      });
    }

    const pair = req.body.pair || "Unknown pair";
    const timeframe = ["1", "2", "5"].includes(req.body.timeframe)
      ? req.body.timeframe : "1";

    const image = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;

    const prompt = `
Analyze this chart screenshot carefully.

Pair: ${pair}
Timeframe: ${timeframe} minutes.

Analyze the possible NEXT candle, not just the current candle.

Check:
- Trend and price structure
- Candle bodies and wicks
- Support and resistance
- Visible momentum indicators

Never invent unseen data or guarantee predictions.
If evidence is unclear or conflicting, choose WAIT.
Confidence must be LOW or MEDIUM.

Use this exact format:

SIGNAL: STRONG BUY / STRONG SELL / BUY / SELL / WAIT
BIAS:
CONFIDENCE:
VISIBLE EVIDENCE:
NEXT-CANDLE SCENARIO:
INVALIDATION / RISK:
`;

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
          input: [{
            role: "user",
            content: [
              { type: "input_text", text: prompt },
              {
                type: "input_image",
                image_url: image,
                detail: "high"
              }
            ]
          }],
          max_output_tokens: 500
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(502).json({
        error: data.error?.message || "AI analysis failed."
      });
    }

    const analysis = data.output_text || "";

    res.json({ analysis });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Server error. Please try again."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("KAVI SIGNAL PRO SERVER READY");
});
