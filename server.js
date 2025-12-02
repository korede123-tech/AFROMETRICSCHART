import express from "express";
import fetch, { Headers, Request, Response, FormData } from "node-fetch";
import dotenv from "dotenv";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

// Load environment variables
dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// __dirname fix for ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve static frontend files
app.use(express.static(path.join(__dirname, "public")));


// ---------------------------
// API ROUTE EXAMPLE (EDIT THIS)
// ---------------------------
app.post("/api/generate", async (req, res) => {
  try {
    const userText = req.body.text;

    // Example: calling external API
    const response = await fetch("https://api.example.com/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: userText }),
    });

    const data = await response.json();
    res.json({ output: data });
  } catch (err) {
    console.error("API Error:", err);
    res.status(500).json({ error: "Something went wrong" });
  }
});


// ---------------------------
// FALLBACK: Serve index.html
// (Required for Vercel / SPAs)
// ---------------------------
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});


// ---------------------------
// LOCAL ONLY
// (Ignored on Vercel)
// ---------------------------
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});

export default app;
