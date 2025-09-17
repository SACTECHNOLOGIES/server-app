// API Key authentication middleware
const VALID_API_KEYS = [
  "my_api_key_123", // Add more keys as needed
];

export default function apiKeyAuth(req, res, next) {
  const apiKey = req.headers["x-api-key"];
  if (!apiKey || !VALID_API_KEYS.includes(apiKey)) {
    return res.status(401).json({ error: "Invalid or missing API key" });
  }
  // Optionally attach info to req
  req.apiKey = apiKey;
  next();
}