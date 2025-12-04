# Bisi – Voice to Voice (Node.js + ElevenLabs)

A minimal system that:
1. Listens to your voice (browser Web Speech API)
2. Converts to text
3. Generates a reply (rule-based)
4. Speaks back with Bisi’s voice using ElevenLabs TTS

## Run

```bash
npm install
cp .env.example .env  # fill with your keys
npm run dev            # or npm start