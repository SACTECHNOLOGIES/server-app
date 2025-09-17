// file: server/middleware/auth.js
import jwt from 'jsonwebtoken';

const authenticateToken = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "No token provided" });
    
    const token = authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: "Token not found in header" });
    
    // Use your actual JWT_SECRET from your .env file in production
    const decoded = jwt.verify(token, "JWT_SECRET"); 
    
    // IMPORTANT: We attach the decoded payload to the request.
    // The payload contains userId, role, etc.
    req.user = decoded; 
    
    next();
  } catch (error) {
    return res.status(403).json({ error: "Invalid or expired token" });
  }
};

export default authenticateToken;