import { verifyAccessToken } from "../services/token.service.js";
import { asyncHandler } from "../utils/async-handler.js";

export const authenticate = asyncHandler(async (req, res, next) => {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    const error = new Error("Authentication required.");
    error.status = 401;
    throw error;
  }

  const token = authorization.slice(7);

  try {
    const payload = verifyAccessToken(token);

    req.user = {
      id: payload.sub,
    };

    next();
  } catch {
    const error = new Error("Invalid or expired access token.");
    error.status = 401;
    throw error;
  }
});
