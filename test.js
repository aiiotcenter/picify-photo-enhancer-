const fetch = require('node-fetch');

async function test() {
  const res = await fetch('http://localhost:3000/api/enhance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: 'faketestkey',
      version: '9283608cc6b7be6b65a8e44983db012355fde4132009bf99d976b2f0896856a3',
      input: { img: 'data:image/jpeg;base64,mock', version: 'v1.4', scale: 2 }
    })
  });
  console.log('Status:', res.status);
  console.log('Text:', await res.text());
}

test();
