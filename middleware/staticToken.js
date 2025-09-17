// Static token authentication middleware
const STATIC_TOKEN = "my_static_token_123"; // Change this to your desired static token

export default function staticTokenAuth(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing or invalid Authorization header" });
  }
  const token = authHeader.split(" ")[1];
  if (token !== STATIC_TOKEN) {
    return res.status(403).json({ error: "Invalid token" });
  }
  req.user = { id: "static-user" };
  next();
}