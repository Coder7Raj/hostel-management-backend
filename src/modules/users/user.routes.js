import { Router } from "express";

import { authenticate } from "../../middleware/authenticate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { getCurrentUser } from "../auth/auth.service.js";

const router = Router();

router.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await getCurrentUser(req.user.id);

    res.status(200).json({
      success: true,
      user,
    });
  }),
);

export default router;
