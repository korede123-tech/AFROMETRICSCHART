import fetch from "node-fetch";
import FormData from "form-data";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const file = req.body.file; // Expect file as Base64 string from frontend
    if (!file) return res.status(400).json({ error: "No file uploaded" });

    const buffer = Buffer.from(file, "base64");

    const formData = new FormData();
    formData.append("file", buffer, { filename: "speech.wav", contentType: "audio/wav" });
    formData.append("model_id", "scribe_v1");

    const response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, ...formData.getHeaders() },
      body: formData,
    });

    if (!response.ok) {
      const text = await response.text();
      console.error("STT error:", text);
      return res.status(500).json({ error: text });
    }

    const data = await response.json();
    res.json({ text: data.text?.trim() || "" });
  } catch (err) {
    console.error("STT failed:", err);
    res.status(500).json({ error: "STT failed" });
  }
}
