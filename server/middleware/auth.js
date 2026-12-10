import jwt from 'jsonwebtoken';

export default function requireAuth(req, res, next) {
  const [type, token] = (req.headers.authorization || '').split(' ');
  if (type !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Login required' });
  }
  try {
    req.userId = Number(jwt.verify(token, process.env.JWT_SECRET).userId);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}