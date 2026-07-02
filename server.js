require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const path = require('path');

const app = express();

// Increase JSON payload limit for large base64 images
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Serve static frontend files from current directory
app.use(express.static(path.join(__dirname)));

app.post('/api/enhance', async (req, res) => {
  const { apiKey, version, input } = req.body;
  const token = (apiKey && apiKey.trim()) || process.env.REPLICATE_API_TOKEN || process.env.REPLICATE_API_KEY;

  if (!token) {
    return res.status(401).send('API Key is required. Please set it in the UI or in a server-side .env file.');
  }

  try {
    // 1. Create prediction
    const createRes = await fetch('https://api.replicate.com/v1/predictions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ version, input }),
    });

    if (!createRes.ok) {
      let detail = 'Failed to start prediction.';
      try {
        const err = await createRes.json();
        detail = err.detail || detail;
      } catch (e) {}
      return res.status(createRes.status).send(detail);
    }

    const prediction = await createRes.json();
    const predId = prediction.id;

    // 2. Poll for prediction status
    let attempts = 0;
    const maxAttempts = 60; // 2 minutes with 2s delay

    while (attempts < maxAttempts) {
      await new Promise(r => setTimeout(r, 2000));
      attempts++;

      const pollRes = await fetch(`https://api.replicate.com/v1/predictions/${predId}`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });

      if (!pollRes.ok) {
        return res.status(500).send('Failed to check status');
      }

      const pollData = await pollRes.json();

      if (pollData.status === 'succeeded') {
        const outputUrl = Array.isArray(pollData.output) ? pollData.output[0] : pollData.output;
        if (!outputUrl) return res.status(500).send('AI returned no output');
        
        // Fetch final image and pipe to client
        const imgRes = await fetch(outputUrl);
        const buffer = await imgRes.buffer();
        
        res.set('Content-Type', imgRes.headers.get('content-type') || 'image/jpeg');
        return res.send(buffer);
      }

      if (pollData.status === 'failed') {
        return res.status(500).send(pollData.error || 'AI processing failed');
      }

      if (pollData.status === 'canceled') {
        return res.status(500).send('Prediction was canceled');
      }
      
      // Still processing, continue loop
    }

    return res.status(504).send('Timed out waiting for AI result. Try again.');

  } catch (error) {
    console.error('Proxy Error:', error);
    res.status(500).send('Internal Server Error: ' + error.message);
  }
});

app.get('/api/config', (req, res) => {
  const hasKey = !!(process.env.REPLICATE_API_TOKEN || process.env.REPLICATE_API_KEY);
  res.json({ hasServerKey: hasKey });
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
